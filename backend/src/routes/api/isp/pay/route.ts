import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { payByCard, payByMomo, payStatus, submitOtp } from "@/server/ispSubscriptions";
import { portalOrigin, publicOrigin } from "@/server/provision";
import { subFrom } from "../access";

// Pay an ISP subscription.
//   POST {id, k, months, autoRenew, method: "momo", phone}      MoMo PIN prompt to the phone
//   POST {id, k, months, autoRenew, method: "card", returnTo}   Paystack checkout link (card and others)
//   GET  ?id=&k=&reference=   paid yet?        PUT {id, k, reference, otp}   Telecel code
const reply = (r: { error: string } | object) =>
  "error" in r ? NextResponse.json({ message: r.error }, { status: 400 }) : NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (limited(`isp-pay|${clientIp(request)}`, 12, 10 * 60 * 1000)) return NextResponse.json({ message: "Too many tries from here. Wait a few minutes." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const found = subFrom(request, body);
  if ("denied" in found) return found.denied;
  const months = Number(body.months);
  const autoRenew = body.autoRenew === true;
  if (body.method === "card") {
    // Back to the same page on this site after Paystack.
    const back = typeof body.returnTo === "string" && body.returnTo.startsWith("/") && !body.returnTo.startsWith("//") ? body.returnTo : "/isp";
    const site = portalOrigin(publicOrigin(request));
    return reply(await payByCard(found.sub, { months, autoRenew, callbackUrl: `${site}${back}` }));
  }
  return reply(await payByMomo(found.sub, { months, autoRenew, phone: String(body.phone ?? "") }));
}

export async function GET(request: Request) {
  const found = subFrom(request);
  if ("denied" in found) return found.denied;
  return reply(await payStatus(found.sub.id, new URL(request.url).searchParams.get("reference") ?? ""));
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const found = subFrom(request, body);
  if ("denied" in found) return found.denied;
  return reply(await submitOtp(found.sub.id, String(body.reference ?? ""), String(body.otp ?? "")));
}
