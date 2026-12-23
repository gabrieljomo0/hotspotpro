import { NextResponse } from "next/server";
import { portalDeactivated } from "@/server/accessGate";
import { askTrial, trialSettings } from "@/server/freeTrial";
import { portalConfigFor, portalDesign } from "@/server/hotspotPages";
import { clientIp, limited } from "@/server/limit";
import { findRouterByToken } from "@/server/provision";

// Public: the Free Trial button on the login page. POST { mac, phone?, code? } with the router's token.
export async function POST(request: Request) {
  if (limited(`trial|${clientIp(request)}`, 10, 60_000)) return NextResponse.json({ message: "Too many attempts. Wait a minute." }, { status: 429 });
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  if (!router || portalDeactivated(router.ip)) return NextResponse.json({ message: "There is no free trial here now." }, { status: 404 });
  const settings = trialSettings(portalConfigFor(token, router.ip), router.ip);
  if (!settings) return NextResponse.json({ message: "There is no free trial here now." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { mac?: unknown; phone?: unknown; code?: unknown };
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 40) : "");
  const answer = await askTrial(settings, { mac: str(body.mac), phone: str(body.phone), code: str(body.code), routerIp: router.ip, businessName: portalDesign(token, router.ip).businessName });
  if (!answer.ok) return NextResponse.json({ message: answer.message }, { status: answer.status });
  return NextResponse.json("sent" in answer ? { sent: true } : { code: answer.code });
}
