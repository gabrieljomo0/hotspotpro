import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { chilliPassword, isLoginGateway } from "@/server/cloudGateway";
import { findRouterByToken } from "@/server/provision";

// Public: an OpenWrt / CoovaChilli access point or a Cudy router wants the voucher password scrambled with its
// login challenge (and its uamsecret, which only HotspotPro and the access point know).
// Body: { rt, challenge, password } → { password: hex }.
export async function POST(request: Request) {
  if (limited(`chilli|${clientIp(request)}`, 600, 60_000)) return NextResponse.json({ message: "Slow down." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { rt?: string; challenge?: string; password?: string } | null;
  const row = body?.rt ? (findRouterByToken(String(body.rt)) as { vendor?: string; chilliSecret?: string } | null) : null;
  if (!row || !isLoginGateway(row)) return NextResponse.json({ message: "Unknown gateway." }, { status: 404 });
  const out = chilliPassword(String(body?.challenge ?? ""), String(body?.password ?? "").slice(0, 64), row.chilliSecret ?? "");
  if (!out) return NextResponse.json({ message: "Bad challenge." }, { status: 400 });
  return NextResponse.json({ password: out }, { headers: { "Cache-Control": "no-store" } });
}
