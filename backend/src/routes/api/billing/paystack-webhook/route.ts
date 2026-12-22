import { NextResponse } from "next/server";
import { applyPayment, webhookSignatureValid } from "@/server/billing";
import { applyIspPayment, isIspPayment } from "@/server/ispSubscriptions";
import { applyCoursePayment, isCoursePayment } from "@/server/learning";
import { applyShopPayment, isShopPayment } from "@/server/shop";

// Paystack calls this when a payment succeeds (also automatic renewals that finish later).
// Set it in the Paystack dashboard: Settings → API Keys & Webhooks → https://<api>/api/billing/paystack-webhook
export async function POST(request: Request) {
  const raw = await request.text();
  if (!webhookSignatureValid(raw, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ message: "Bad signature." }, { status: 401 });
  }
  const event = (() => { try { return JSON.parse(raw) as { event?: string; data?: Record<string, unknown> }; } catch { return {}; } })();
  if (event.event === "charge.success" && event.data) {
    // Course payments from the Learn area, everything else is a business subscription.
    if (isCoursePayment(event.data)) applyCoursePayment(event.data);
    else if (isIspPayment(event.data)) applyIspPayment(event.data);
    else if (isShopPayment(event.data)) applyShopPayment(event.data);
    else applyPayment(event.data);
  }
  return NextResponse.json({ ok: true });
}
