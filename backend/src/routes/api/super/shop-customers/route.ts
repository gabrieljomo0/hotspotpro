import { NextResponse } from "next/server";
import { removeShopCustomer, shopCustomers, stopOffers, textShopCustomers } from "@/server/shopCustomers";
import { addAudit } from "@/server/store";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin → Shop → Customers.
//   GET                                                                 people with a shop account
//   POST { action: "text", kind: "invoice" | "offer", ids, message }    text them (100 at most each time)
//   POST { action: "stopOffers" | "delete", id }
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(shopCustomers(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: unknown; ids?: unknown; kind?: unknown; message?: unknown };
  if (body.action === "text") {
    const result = await textShopCustomers(body);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "broadcast-sms", text: `Texted ${result.sent} shop customers${result.failed ? `, ${result.failed} failed` : ""}`, actor: guard.email });
    return NextResponse.json(result);
  }
  const ok = body.action === "stopOffers" ? stopOffers(body.id) : body.action === "delete" ? removeShopCustomer(body.id) : null;
  if (ok === null) return NextResponse.json({ message: "Unknown action." }, { status: 400 });
  if (!ok) return NextResponse.json({ message: "That customer is no longer there." }, { status: 404 });
  addAudit({ type: "site", text: body.action === "delete" ? "Deleted a shop account" : "Stopped offers for a shop customer", actor: guard.email });
  return NextResponse.json({ ok: true });
}
