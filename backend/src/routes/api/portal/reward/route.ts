import { NextResponse } from "next/server";
import { portalDeactivated } from "@/server/accessGate";
import { crowdLimited } from "@/server/limit";
import { claimReward, rewardFor } from "@/server/loyalty";
import { findRouterByToken } from "@/server/provision";

// Public: the free voucher a returning phone earned, on the login page. The voucher only works on that phone.
//   POST { mac }              → { reward: { packageName, earnBy, have, goal, ready } | null }
//   POST { mac, claim: true } → { code }          (header x-hsp-rt: <router token>)
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { mac?: unknown; claim?: unknown };
  const claim = body.claim === true;
  // Everyone in one shop has the same address, so looking is allowed often and taking less.
  if (crowdLimited(claim ? "reward-take" : "reward", request, body.mac, claim ? 5 : 30, claim ? 60 : 1200)) return NextResponse.json({ message: "Too many attempts. Wait a minute." }, { status: 429 });
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  if (!router || portalDeactivated(router.ip)) return NextResponse.json({ reward: null });
  const mac = typeof body.mac === "string" ? body.mac.slice(0, 40) : "";
  if (!claim) return NextResponse.json({ reward: rewardFor(mac, router.ip) }, { headers: { "Cache-Control": "no-store" } });
  const code = claimReward(mac, router.ip);
  return code ? NextResponse.json({ code }) : NextResponse.json({ message: "There is no free voucher for this phone yet." }, { status: 404 });
}
