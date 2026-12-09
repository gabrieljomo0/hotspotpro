import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { listSubscribers, removeSubscriber } from "@/server/subscribers";

// Super admin → Subscribers. GET: everyone who subscribed. POST { action: "remove", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ subscribers: listSubscribers() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
  if (body.action === "remove" && typeof body.id === "string") {
    if (!removeSubscriber(body.id)) return NextResponse.json({ message: "Not found." }, { status: 404 });
    addAudit({ type: "site", text: "Removed a subscriber", actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
