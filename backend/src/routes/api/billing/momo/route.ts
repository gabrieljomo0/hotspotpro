import { NextResponse } from "next/server";
import { momoStatus, productOf, startMomoPayment, submitMomoCode } from "@/server/billing";
import { billingSession } from "@/server/billingAuth";

// Pay the subscription with mobile money: the PIN prompt goes straight to the owner's phone.
//   POST { months, autoRenew, phone }  send the prompt
//   GET  ?reference=…                  has it been approved?
//   PUT  { reference, otp }            Telecel only: the code the network sent
function reply(result: Awaited<ReturnType<typeof momoStatus>>) {
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { months?: number; autoRenew?: boolean; phone?: string; product?: string; plan?: string; routers?: unknown; bundle?: unknown };
  const months = Number(body.months);
  if (!Number.isFinite(months) || months < 1 || months > 36) return NextResponse.json({ message: "Choose between 1 and 36 months." }, { status: 400 });
  return reply(await startMomoPayment(who.tenantId, { months, autoRenew: body.autoRenew === true, phone: String(body.phone ?? ""), product: productOf(body.product), plan: body.plan, bundle: String(body.bundle ?? ""), routers: Array.isArray(body.routers) ? body.routers.map(String).slice(0, 500) : undefined }));
}

export async function GET(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  return reply(await momoStatus(who.tenantId, new URL(request.url).searchParams.get("reference") ?? ""));
}

export async function PUT(request: Request) {
  const who = billingSession(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { reference?: string; otp?: string };
  return reply(await submitMomoCode(who.tenantId, String(body.reference ?? ""), String(body.otp ?? "")));
}
