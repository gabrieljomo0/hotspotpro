import { NextResponse } from "next/server";
import { productOf, startPayment } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";
import { portalOrigin, publicOrigin } from "@/server/provision";

// POST { months, autoRenew }: start paying on Paystack. Returns the checkout link to open.
export async function POST(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { months?: number; autoRenew?: boolean; product?: string; plan?: string; routers?: unknown; bundle?: unknown };
  const product = productOf(body.product);
  const months = Number(body.months);
  if (!Number.isFinite(months) || months < 1 || months > 36) return NextResponse.json({ message: "Choose between 1 and 36 months." }, { status: 400 });
  const site = portalOrigin(publicOrigin(request));
  const result = await startPayment(who.tenantId, { months, autoRenew: body.autoRenew === true, callbackUrl: `${site}/dashboards/settings/${product === "siteblock" ? "site-blocking" : product === "sms" ? "sms" : "subscription"}?paystack=1`, product, plan: body.plan, bundle: String(body.bundle ?? ""), routers: Array.isArray(body.routers) ? body.routers.map(String).slice(0, 500) : undefined });
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
