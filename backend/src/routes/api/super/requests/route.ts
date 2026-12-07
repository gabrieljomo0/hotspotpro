import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { gatewayRequests } from "@/server/superStats";
import { addAudit, listTenants, platformSettings, setPlatformSettings } from "@/server/store";

// Super admin: everything business owners are waiting on — payment gateway requests and referral withdrawals.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const withdrawals = listTenants()
    .flatMap((t) => (t.referralWithdrawals ?? []).map((w) => ({ ...w, tenantId: t.id, business: t.name })))
    .sort((a, b) => Number(a.status !== "pending") - Number(b.status !== "pending") || b.at.localeCompare(a.at));
  return NextResponse.json({ gateways: gatewayRequests(platformSettings().handledRequests ?? []), withdrawals });
}

// PATCH { key, handled }: tick a gateway request off (or put it back on the list).
export async function PATCH(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { key?: string; handled?: boolean };
  const key = String(body.key ?? "");
  const row = gatewayRequests([]).find((r) => r.key === key);
  if (!row) return NextResponse.json({ message: "Request not found." }, { status: 404 });
  const current = new Set(platformSettings().handledRequests ?? []);
  if (body.handled === false) current.delete(key);
  else current.add(key);
  setPlatformSettings({ handledRequests: [...current] });
  addAudit({ type: "gateway-request", text: `Gateway request "${row.gatewayName}" from "${row.business}" marked ${body.handled === false ? "open" : "done"}`, tenantId: row.tenantId, actor: guard.email });
  return NextResponse.json({ ok: true });
}
