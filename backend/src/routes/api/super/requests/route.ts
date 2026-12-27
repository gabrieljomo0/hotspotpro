import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { requestItems } from "@/server/superRequests";
import { gatewayRequests } from "@/server/superStats";
import { addAudit, listTenants, platformSettings, setPlatformSettings } from "@/server/store";

// Super admin: everything waiting on the super admin (items); gateways and withdrawals are the older two lists.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const withdrawals = listTenants()
    .flatMap((t) => (t.referralWithdrawals ?? []).map((w) => ({ ...w, tenantId: t.id, business: t.name })))
    .sort((a, b) => Number(a.status !== "pending") - Number(b.status !== "pending") || b.at.localeCompare(a.at));
  return NextResponse.json({ gateways: gatewayRequests(platformSettings().handledRequests ?? []), withdrawals, items: requestItems() });
}

// PATCH { key, handled }: tick a gateway request or a hotspot estimate off (or put it back on the list).
export async function PATCH(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { key?: string; handled?: boolean };
  const key = String(body.key ?? "");
  const row = requestItems().find((r) => r.key === key && (r.kind === "gateway" || r.kind === "estimate"));
  if (!row) return NextResponse.json({ message: "Request not found." }, { status: 404 });
  const current = new Set(platformSettings().handledRequests ?? []);
  if (body.handled === false) current.delete(key);
  else current.add(key);
  setPlatformSettings({ handledRequests: [...current] });
  addAudit({ type: "request", text: `"${row.what}" from "${row.from}" marked ${body.handled === false ? "open" : "done"}`, tenantId: row.tenantId, actor: guard.email });
  return NextResponse.json({ ok: true });
}
