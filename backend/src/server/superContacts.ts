// Super admin -> Messages: the people on the platform and how to reach them.
//   Account holders: business owners who created an account (name, email, phone, WhatsApp).
//   Installers: installers added by businesses.
//   WiFi clients: everyone who bought a voucher online at any business (their Mobile Money number).
// Texts go through the super admin's own SMS gateway. WiFi clients only get texts if they ticked
// "Send me offers" when buying (data-protection law).

import { customerContacts, phoneKey, platformGroups } from "./community";
import { sendSms } from "./sms";
import { addAudit, getState, listAccounts, listTenants, withTenant } from "./store";

export type Holder = { name: string; email: string; phone: string; business: string; tenantId: string; createdAt: string };
export type InstallerRow = { name: string; email: string; phone: string; business: string; tenantId: string };
export type ClientRow = { phone: string; business: string; tenantId: string; purchases: number; lastAt: string; optIn: boolean };

export function platformContacts() {
  const tenants = listTenants();
  const nameOf = (id: string) => tenants.find((t) => t.id === id)?.name ?? "—";
  const holders: Holder[] = listAccounts()
    .filter((a) => a.role !== "superadmin")
    .map((a) => ({ name: a.name ?? "", email: a.email ?? "", phone: a.phone || a.whatsapp || "", business: a.businessName || nameOf(a.tenantId), tenantId: a.tenantId, createdAt: a.createdAt }));
  const installers: InstallerRow[] = [];
  const clients: ClientRow[] = [];
  for (const t of tenants) {
    withTenant(t.id, () => {
      const rows = getState("installers")?.value;
      if (Array.isArray(rows))
        for (const r of rows as Record<string, unknown>[])
          installers.push({ name: String(r.name ?? ""), email: String(r.email ?? ""), phone: String(r.phone ?? ""), business: t.name, tenantId: t.id });
      for (const c of customerContacts()) clients.push({ phone: c.phone, business: t.name, tenantId: t.id, purchases: c.purchases, lastAt: c.lastAt, optIn: c.optIn });
    });
  }
  holders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  clients.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return { holders, installers, clients, groups: platformGroups() };
}

export type Audience = "holders" | "installers" | "clients";

/** Text everyone in an audience (or only the numbers given). */
export async function textAudience(audience: Audience, message: string, by: string, only?: string[]): Promise<{ sent: number; skipped: number; failed: number }> {
  const all = platformContacts();
  const wanted = only?.length ? new Set(only.map(phoneKey)) : null;
  const list =
    audience === "holders"
      ? all.holders.map((h) => ({ phone: h.phone, ok: true }))
      : audience === "installers"
        ? all.installers.map((i) => ({ phone: i.phone, ok: true }))
        : all.clients.map((c) => ({ phone: c.phone, ok: c.optIn }));
  const superAccount = listAccounts().find((a) => a.role === "superadmin");
  if (!superAccount) return { sent: 0, skipped: 0, failed: 0 };
  const seen = new Set<string>();
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const row of list) {
    const key = phoneKey(row.phone);
    if (key.length < 9 || seen.has(key) || (wanted && !wanted.has(key))) continue;
    seen.add(key);
    if (!row.ok) {
      skipped += 1;
      continue;
    }
    if (sent + failed >= 1000) break;
    const r = await withTenant(superAccount.tenantId, () => sendSms(row.phone, `HotspotPro: ${message.trim()}`.slice(0, 450)));
    if (r.ok) sent += 1;
    else failed += 1;
  }
  addAudit({ type: "broadcast-sms", text: `${by} texted ${sent} ${audience}${skipped ? `, ${skipped} skipped (no consent)` : ""}${failed ? `, ${failed} failed` : ""}`, actor: by });
  return { sent, skipped, failed };
}
