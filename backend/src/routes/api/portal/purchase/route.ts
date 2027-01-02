import { NextResponse } from "next/server";
import { crowdLimited } from "@/server/limit";
import { findRouterByToken, publicOrigin } from "@/server/provision";
import { createPurchase } from "@/server/purchase";
import { autoRenewOn, voucherAsking, runningOutOn } from "@/server/runningOut";
import { portalDeactivated } from "@/server/accessGate";

// Public: a customer starts buying a package.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, string | undefined> & { topUp?: { code?: unknown; mac?: unknown } };
  if (crowdLimited("buy", request, body.phone, 8, 120)) {
    return NextResponse.json({ message: "Too many attempts. Wait a minute and try again." }, { status: 429 });
  }
  // The router's own token says where the customer is; the address in the form is only used without one.
  const routerIp = findRouterByToken((request.headers.get("x-hsp-rt") || "").trim())?.ip ?? body.routerIp ?? null;
  if (portalDeactivated(routerIp)) {
    return NextResponse.json({ message: "This Wi-Fi network has been deactivated. Please contact the network administrator to restore service.", deactivated: true }, { status: 403 });
  }
  if (!body.packageId || !body.phone) return NextResponse.json({ message: "Choose a package and enter your phone number." }, { status: 400 });
  // Top up: more for the voucher this phone has, found by its code or by the phone itself.
  const topUp = body.topUp && typeof body.topUp === "object" && routerIp && runningOutOn() ? voucherAsking(body.topUp, routerIp) : null;
  if (body.topUp && !topUp) return NextResponse.json({ message: "We could not find your voucher on this WiFi. Buy a new one instead." }, { status: 404 });
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 120) : "";
  const buyerType = topUp ? "self" : body.buyerType === "other" || body.buyerType === "device" ? body.buyerType : "self";
  const result = await createPurchase({
    packageId: String(body.packageId),
    phone: String(body.phone),
    buyerType,
    recipientPhone: body.recipientPhone,
    deviceMac: body.deviceMac,
    routerIp,
    origin: publicOrigin(request),
    // A mistyped email must not stop the sale: it is only kept when it looks right.
    email: /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email) ? email : undefined,
    marketingOptIn: String(body.marketingOptIn) === "true",
    topUpFor: topUp?.code,
    autoRenew: String(body.autoRenew) === "true" && autoRenewOn(routerIp),
    method: typeof body.method === "string" ? body.method.slice(0, 20) : undefined,
  });
  if (!result.ok) return NextResponse.json({ message: result.message }, { status: result.status });
  return NextResponse.json({ reference: result.payment.id, mode: result.payment.gateway });
}
