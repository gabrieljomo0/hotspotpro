import { NextResponse } from "next/server";
import { applyPayment, webhookSignatureValid } from "@/server/billing";

// Paystack calls this when a payment succeeds (also automatic renewals that finish later).
// Set it in the Paystack dashboard: Settings → API Keys & Webhooks → https://<api>/api/billing/paystack-webhook
export async function POST(request: Request) {
  const raw = await request.text();
  if (!webhookSignatureValid(raw, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ message: "Bad signature." }, { status: 401 });
  }
  const event = (() => { try { return JSON.parse(raw) as { event?: string; data?: Record<string, unknown> }; } catch { return {}; } })();
  if (event.event === "charge.success" && event.data) applyPayment(event.data);
  return NextResponse.json({ ok: true });
}
