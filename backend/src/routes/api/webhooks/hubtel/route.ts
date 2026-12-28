import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { clientIp, limited } from "@/server/limit";
import { webhookSecret } from "@/server/payments";
import { askGateway, markFailed, markPaid, maySettle } from "@/server/purchase";
import { addEvent, getPayment, tenantOfPayment, withTenant } from "@/server/store";

// Hubtel payment callback. The address we give Hubtel for each payment already
// carries ?secret=...; a callback without it is not trusted by itself — we ask
// Hubtel's status API whether the payment really happened.
export async function POST(request: Request) {
  const given = new URL(request.url).searchParams.get("secret") ?? request.headers.get("x-webhook-secret") ?? "";
  const expected = webhookSecret();
  const trusted = given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));

  // Without the secret anybody can post here: enough for real ones, not for a flood.
  if (!trusted && limited(`hook|${clientIp(request)}`, 120, 60_000)) return NextResponse.json({ message: "Too many requests." }, { status: 429 });

  const raw = await request.text();
  let body: unknown = raw;
  try { body = JSON.parse(raw); } catch { /* keep raw text */ }
  const b = body as { ResponseCode?: string; Message?: string; Data?: { ClientReference?: string; Amount?: number; TransactionId?: string } };
  const ref = b?.Data?.ClientReference;
  // The callback doesn't say which business it is for, but the payment reference does.
  const tenantId = ref ? tenantOfPayment(ref) : null;
  if (tenantId || trusted) addEvent({
    tenantId, id: crypto.randomUUID(), source: "hubtel", receivedAt: new Date().toISOString(), verified: trusted,
    headers: { "content-type": request.headers.get("content-type") ?? "" }, body,
  });

  if (!tenantId) return NextResponse.json({ received: true });
  return withTenant(tenantId, () => settle(b, trusted, ref!));
}

async function settle(
  b: { ResponseCode?: string; Message?: string; Data?: { ClientReference?: string; Amount?: number; TransactionId?: string } },
  trusted: boolean,
  ref: string,
) {
  const payment = getPayment(ref);
  // Also one we had given up on: the money is there, so the voucher is owed.
  if (payment && maySettle(payment)) {
    if (trusted) {
      if (b.ResponseCode === "0000") markPaid(payment.id, { providerTxId: b.Data?.TransactionId, amount: b.Data?.Amount });
      else markFailed(payment.id, b.Message || "The payment was declined.");
    } else if (payment.gateway === "hubtel") await askGateway(payment);
  }
  return NextResponse.json({ received: true });
}
