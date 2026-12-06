import { NextResponse } from "next/server";
import { setAutoRenew } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";
import { addAudit } from "@/server/store";

// PUT { enabled }: switch automatic renewal on or off.
export async function PUT(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { enabled?: boolean };
  const enabled = body.enabled === true;
  addAudit({ type: "billing", text: `Automatic renewal switched ${enabled ? "on" : "off"}.`, tenantId: who.tenantId, actor: who.actor });
  return NextResponse.json(setAutoRenew(who.tenantId, enabled));
}
