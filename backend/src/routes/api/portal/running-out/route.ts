import { NextResponse } from "next/server";
import { portalDeactivated } from "@/server/accessGate";
import { letIn } from "@/server/letIn";
import { crowdLimited } from "@/server/limit";
import { findRouterByToken } from "@/server/provision";
import { customerView, runningOutOn, setAutoRenew, voucherAsking } from "@/server/runningOut";

// Public: is this phone's internet about to finish (or did it just finish)? For the pop-up on the login page and
// the "You're connected" page. The voucher code, or the phone's own address, says whose voucher it is.
//   POST { code | mac }                         → { view: {...} | null }
//   POST { code | mac, action: "continue" }     → the router puts the phone back online
//   POST { code | mac, action: "auto", on }     → auto renew on or off      (header x-hsp-rt: <router token>)
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { code?: unknown; mac?: unknown; action?: unknown; on?: unknown };
  const act = body.action === "continue" || body.action === "auto";
  if (crowdLimited(act ? "low-act" : "low", request, body.code ?? body.mac, act ? 10 : 30, act ? 120 : 1200)) return NextResponse.json({ message: "Too many attempts. Wait a minute." }, { status: 429 });
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  if (!router || !runningOutOn() || portalDeactivated(router.ip)) return NextResponse.json({ view: null });
  const v = voucherAsking(body, router.ip);
  if (!v) return NextResponse.json({ view: null });
  if (body.action === "continue") return NextResponse.json({ ok: letIn(v.code) });
  if (body.action === "auto" && !setAutoRenew(v, body.on === true)) return NextResponse.json({ message: "Top up here once first. Then we know which number to ask." }, { status: 400 });
  return NextResponse.json({ view: customerView(voucherAsking(body, router.ip) ?? v, router.ip) }, { headers: { "Cache-Control": "no-store" } });
}
