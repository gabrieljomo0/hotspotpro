import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { paystackStatus } from "@/server/payments";
import { markFailed, markPaid } from "@/server/purchase";
import { addEvent, getPayment, tenantOfPayment, withTenant } from "@/server/store";

// Paystack callback for a business's own Paystack account (WiFi package sales). Set in the business's
// Paystack dashboard as the webhook URL. The body is not trusted: the payment reference tells us the
// business, then we ask Paystack itself (with that business's key) what really happened.
export async function POST(request: Request) {
  const raw = await request.text();
  let body: unknown = raw;
  try { body = JSON.parse(raw); } catch { /* keep raw text */ }
  const ref = String((body as { data?: { reference?: unknown } })?.data?.reference ?? "");
  const tenantId = /^[A-Z0-9]{8,40}$/.test(ref) ? tenantOfPayment(ref) : null;
  addEvent({
    tenantId, id: crypto.randomUUID(), source: "other", receivedAt: new Date().toISOString(), verified: false,
    headers: { "content-type": request.headers.get("content-type") ?? "", "x-source": "paystack" }, body,
  });
  if (!tenantId) return NextResponse.json({ received: true });
  return withTenant(tenantId, async () => {
    const payment = getPayment(ref);
    if (payment?.status === "pending" && payment.gateway === "paystack") {
      const r = await paystackStatus(payment.id, payment.routerIp);
      if (r.status === "paid") markPaid(payment.id, { amount: r.amount });
      else if (r.status === "failed") markFailed(payment.id, "The payment was declined.");
    }
    return NextResponse.json({ received: true });
  });
}
