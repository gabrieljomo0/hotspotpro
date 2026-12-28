import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { clientIp, limited } from "@/server/limit";
import { askGateway } from "@/server/purchase";
import { addEvent, getPayment, tenantOfPayment, withTenant } from "@/server/store";

// Paystack callback for a business's own Paystack account (WiFi package sales). Set in the business's
// Paystack dashboard as the webhook URL. The body is not trusted: the payment reference tells us the
// business, then we ask Paystack itself (with that business's key) what really happened.
export async function POST(request: Request) {
  if (limited(`hook-ps|${clientIp(request)}`, 1200, 60_000)) return NextResponse.json({ message: "Too many requests." }, { status: 429 });
  const raw = await request.text();
  let body: unknown = raw;
  try { body = JSON.parse(raw); } catch { /* keep raw text */ }
  const ref = String((body as { data?: { reference?: unknown } })?.data?.reference ?? "");
  const tenantId = /^[A-Z0-9]{8,40}$/.test(ref) ? tenantOfPayment(ref) : null;
  if (tenantId) addEvent({
    tenantId, id: crypto.randomUUID(), source: "other", receivedAt: new Date().toISOString(), verified: false,
    headers: { "content-type": request.headers.get("content-type") ?? "", "x-source": "paystack" }, body,
  });
  if (!tenantId) return NextResponse.json({ received: true });
  return withTenant(tenantId, async () => {
    const payment = getPayment(ref);
    if (payment?.gateway === "paystack") await askGateway(payment);
    return NextResponse.json({ received: true });
  });
}
