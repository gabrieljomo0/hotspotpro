// The QR code on a printed voucher opens <site>/v/<business>#<code>. The business is written as a short name made from
// its id, so nothing private is on the paper and the voucher still works after its router was replaced.

import { createHash } from "node:crypto";
import { isCloudRow, isLoginGateway } from "./cloudGateway";
import { findVoucher, voucherAllowedOnRouter } from "./packages";
import { routerRows } from "./routerUsage";
import { routersCallingFrom } from "./siteUsage";
import { listTenants } from "./store";

export const scanId = (tenantId: string) => createHash("sha256").update(`scan|${tenantId}`).digest("base64url").replace(/[-_]/g, "").slice(0, 7);

const known = new Map<string, string>();
export function tenantOfScan(id: string): string | null {
  if (!/^[A-Za-z0-9]{7}$/.test(id)) return null;
  const tenants = listTenants();
  const had = known.get(id);
  if (had && tenants.some((t) => t.id === had)) return had;
  const found = tenants.find((t) => scanId(t.id) === id)?.id ?? null;
  if (found) known.set(id, found);
  return found;
}

type Row = { ip: string; name?: string; provisioningToken?: string; hotspotGatewayIp?: string; wanAddress?: string };
/** Set up by HotspotPro and running its own login page (a MikroTik), so its login address is known. */
export const hasOwnLogin = (row: unknown) => !!(row as Row).provisioningToken && !isCloudRow(row) && !isLoginGateway(row);

/** The Wi-Fi a voucher is for, as the phone that scanned it needs it. Inside the business (withTenant). Null: no such voucher. */
export function scanned(code: string, from: string) {
  const v = findVoucher(code);
  if (!v) return null;
  const rows = (routerRows() as unknown as Row[]).filter((r) => r.provisioningToken && voucherAllowedOnRouter(v.batchId, v.packageName, r.ip));
  // The phone comes from the same internet address as the router: it is on that Wi-Fi now.
  const calling = new Set(routersCallingFrom(from));
  const near = rows.find((r) => calling.has(r.provisioningToken!) || (!!r.wanAddress && r.wanAddress === from));
  const row = near ?? rows[0];
  if (!row) return { wifi: "", here: false, login: "" };
  const gateway = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(row.hotspotGatewayIp?.trim() ?? "") ? row.hotspotGatewayIp!.trim() : "10.10.0.1";
  return { wifi: rows.length === 1 || near ? String(row.name ?? "").split(" (")[0].trim().slice(0, 48) : "", here: !!near, login: hasOwnLogin(row) ? `http://${gateway}/login` : "" };
}
