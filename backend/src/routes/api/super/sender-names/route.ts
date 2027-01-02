import { NextResponse } from "next/server";
import { decideSender } from "@/server/buyerSms";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin → Requests: a business's SMS sender name.   POST { tenantId, name, action: "approve" | "reject" | "stop" }
export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { tenantId?: unknown; name?: unknown; action?: unknown };
  const action = (["approve", "reject", "stop"] as const).find((a) => a === body.action);
  if (!action) return NextResponse.json({ message: "Choose what to do." }, { status: 400 });
  const r = decideSender(String(body.tenantId ?? ""), action, String(body.name ?? ""), guard.email ?? "super admin");
  return "error" in r ? NextResponse.json({ message: r.error }, { status: 409 }) : NextResponse.json({ ok: true });
}
