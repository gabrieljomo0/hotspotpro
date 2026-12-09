import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { listEstimates, removeEstimate } from "@/server/hotspotPlan";

// Super admin → Hotspot plans. GET: every invoice made on the Hotspot Plan page. POST { action: "remove", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ estimates: listEstimates() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
  if (body.action === "remove" && typeof body.id === "string") {
    if (!removeEstimate(body.id)) return NextResponse.json({ message: "Not found." }, { status: 404 });
    addAudit({ type: "site", text: "Removed a hotspot plan invoice", actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
