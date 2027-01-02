// Super admin -> Messages: the people on the platform and how to reach them.
//   Account holders: business owners who created an account (name, email, phone, WhatsApp).
//   Installers: installers added by businesses.
//   WiFi clients: everyone who bought a voucher online at any business (their Mobile Money number, and email if they typed one).
// Texts go through the super admin's own SMS gateway. WiFi clients only get texts if they ticked
// "Send me offers" when buying (data-protection law).

import { cleanGroupLink, customerContacts, phoneKey, platformGroups } from "./community";
import { contactBook, fill } from "./groupInvites";
import { sendMailToMany } from "./mail";
import { sendSms } from "./sms";
import { addAudit, getState, listAccounts, listTenants, platformSettings, withTenant } from "./store";

export type Holder = { name: string; email: string; phone: string; business: string; tenantId: string; createdAt: string };
export type InstallerRow = { name: string; email: string; phone: string; business: string; tenantId: string };
export type ClientRow = { phone: string; email: string; business: string; tenantId: string; purchases: number; lastAt: string; optIn: boolean };

export function platformContacts() {
  const tenants = listTenants();
  const holders: Holder[] = listAccounts()
    .filter((a) => a.role !== "superadmin")
    .map((a) => ({ name: a.name ?? "", email: a.email ?? "", phone: a.phone || a.whatsapp || "", business: tenants.find((t) => t.id === a.tenantId)?.name || a.businessName || "—", tenantId: a.tenantId, createdAt: a.createdAt }));
  const installers: InstallerRow[] = [];
  const clients: ClientRow[] = [];
  for (const t of tenants) {
    withTenant(t.id, () => {
      const rows = getState("installers")?.value;
      if (Array.isArray(rows))
        for (const r of rows as Record<string, unknown>[])
          installers.push({ name: String(r.name ?? ""), email: String(r.email ?? ""), phone: String(r.phone ?? ""), business: t.name, tenantId: t.id });
      for (const c of customerContacts()) clients.push({ phone: c.phone, email: c.email, business: t.name, tenantId: t.id, purchases: c.purchases, lastAt: c.lastAt, optIn: c.optIn });
    });
  }
  holders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  clients.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  const agents: InstallerRow[] = contactBook().filter((c) => c.kind === "agent").map((c) => ({ name: c.name, email: c.email, phone: c.phone, business: c.business, tenantId: c.tenantId }));
  return { holders, agents, installers, clients, groups: { ...platformGroups(), agents: cleanGroupLink(platformSettings().agentsGroupLink) } };
}

export type Audience = "holders" | "agents" | "installers" | "clients";

/** Email an audience (or only the addresses given). WiFi clients: only those who typed one and agreed to offers. */
export async function emailAudience(audience: Audience, subject: string, message: string, by: string, only?: string[]) {
  const all = platformContacts();
  const rows = audience === "holders" ? all.holders : audience === "agents" ? all.agents : audience === "installers" ? all.installers : all.clients.filter((c) => c.optIn);
  // An empty list means nobody was chosen, never everybody.
  const wanted = only ? new Set(only.map((e) => e.trim().toLowerCase())) : null;
  const list = [...new Set(rows.map((r) => r.email.trim().toLowerCase()))].filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && (!wanted || wanted.has(e))).slice(0, 1000);
  const r = await sendMailToMany(list, subject, message);
  addAudit({ type: "broadcast-email", text: `${by} emailed ${r.sent} ${audience}${r.failed ? `, ${r.failed} failed` : ""}`, actor: by });
  return { sent: r.sent, skipped: 0, failed: r.failed, detail: r.detail };
}

/** Text everyone in an audience (or only the numbers given). {name} becomes each person's first name, {business} their business. */
export async function textAudience(audience: Audience, message: string, by: string, only?: string[]): Promise<{ sent: number; skipped: number; failed: number }> {
  const all = platformContacts();
  const wanted = only ? new Set(only.map(phoneKey)) : null;
  const list =
    audience === "holders"
      ? all.holders.map((h) => ({ phone: h.phone, name: h.name, business: h.business, ok: true }))
      : audience === "agents" || audience === "installers"
        ? all[audience].map((i) => ({ phone: i.phone, name: i.name, business: i.business, ok: true }))
        : all.clients.map((c) => ({ phone: c.phone, name: "", business: c.business, ok: c.optIn }));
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
    const r = await withTenant(superAccount.tenantId, () => sendSms(row.phone, `HotspotPro: ${fill(message.trim(), row.name, row.business === "—" ? "" : row.business)}`.slice(0, 450)));
    if (r.ok) sent += 1;
    else failed += 1;
  }
  addAudit({ type: "broadcast-sms", text: `${by} texted ${sent} ${audience}${skipped ? `, ${skipped} skipped (no consent)` : ""}${failed ? `, ${failed} failed` : ""}`, actor: by });
  return { sent, skipped, failed };
}
