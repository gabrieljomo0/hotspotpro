import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { markForwarded, saveIspSettings, superIsp } from "@/server/ispSubscriptions";

// Super admin → ISP subscriptions.
// GET: settings, every subscription, payments still to pay to the provider, totals.
// POST { action: "settings", on?, landing?, feePercent?, providers? } | { action: "forwarded", subId, reference, note? }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(superIsp(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "settings") {
    const r = saveIspSettings(body);
    if ("error" in r) return NextResponse.json({ message: r.error }, { status: 400 });
    addAudit({ type: "isp", text: `ISP subscriptions ${r.on ? "on" : "off"}, landing page ${r.landing ? "on" : "off"}, fee ${r.feePercent}%`, actor: guard.email });
    return NextResponse.json(superIsp());
  }
  if (body.action === "forwarded") {
    const r = markForwarded(String(body.subId ?? ""), String(body.reference ?? ""), guard.email, String(body.note ?? ""));
    if ("error" in r) return NextResponse.json({ message: r.error }, { status: 400 });
    return NextResponse.json(superIsp());
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
