import { NextResponse } from "next/server";
import { forgetPaymentMethod } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";
import { addAudit } from "@/server/store";

// DELETE: forget the saved card or mobile money number (automatic renewal stops).
export async function DELETE(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  addAudit({ type: "billing", text: "Saved payment method removed.", tenantId: who.tenantId, actor: who.actor });
  return NextResponse.json(forgetPaymentMethod(who.tenantId));
}
