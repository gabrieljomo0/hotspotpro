// Super admin -> Contacts: everyone with an account, with their name, number and email, and the WhatsApp
// group invitation that is texted to them when the account is created.
//
// WhatsApp does not let an app add people to a group, so each person gets the group's invite link by SMS
// (the super admin's own gateway) and joins with it. No link saved in Settings = nothing is sent.
//   Business owner: at sign-up, or when an installer hands the business over.
//   Agent: when the business approves them (not when they only apply).
//   Installer: when a business adds them, or when the super admin certifies them.
// Each person is texted once per kind of account, and never twice with the same link.

import { cleanGroupLink, phoneKey } from "./community";
import { listInstallerApps } from "./certifiedInstallers";
import { platformSms } from "./installers";
import { limited } from "./limit";
import { toInternational } from "./sms";
import { addAudit, getState, listAccounts, listTenants, platformSettings, setPlatformSettings, withTenant } from "./store";

export type ContactKind = "owner" | "agent" | "installer";
export const CONTACT_KINDS: ContactKind[] = ["owner", "agent", "installer"];
export type ContactRow = {
  id: string; kind: ContactKind; name: string;
  /** With the country code, e.g. +233244123456 ("" when they gave none). */
  phone: string;
  email: string; business: string; tenantId: string; joinedAt: string | null; invitedAt: string | null;
};
type Row = Record<string, unknown>;

const NOT_YET = new Set(["Pending", "Incomplete"]);
const OFF = new Set(["Suspended", "Deactivated"]);
const str = (v: unknown) => String(v ?? "").trim();
const hasNumber = (phone: string) => phone.replace(/[^0-9]/g, "").length >= 9;
const inviteKey = (kind: ContactKind, phone: string) => `${kind}:${phoneKey(phone)}`;
const intl = (phone: string) => (hasNumber(phone) ? `+${toInternational(phone)}` : "");
const rowPhone = (r: Row) => str(r.phone) || str(r.whatsapp);

/** The invite link each kind of account is sent. */
export function inviteLinks(): Record<ContactKind, string> {
  const p = platformSettings();
  return { owner: cleanGroupLink(p.ownersGroupLink), agent: cleanGroupLink(p.agentsGroupLink), installer: cleanGroupLink(p.installersGroupLink) };
}

function isoDate(value: unknown): string | null {
  const ms = Date.parse(str(value));
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export function contactBook(): ContactRow[] {
  const sent = platformSettings().groupInvites ?? {};
  const rows: ContactRow[] = [];
  const add = (r: Omit<ContactRow, "invitedAt">) => rows.push({ ...r, invitedAt: (r.phone && sent[inviteKey(r.kind, r.phone)]?.at) || null });
  const tenants = listTenants();
  for (const a of listAccounts()) {
    if (a.role === "superadmin") continue;
    const t = tenants.find((x) => x.id === a.tenantId);
    // An installer is still setting it up: the owner has not been given the account yet.
    if (t?.handover === "setup") continue;
    const phone = a.phone || a.whatsapp || "";
    add({
      id: a.id, kind: a.role === "installer" ? "installer" : "owner", name: a.name ?? "", email: a.email ?? "",
      phone: t ? withTenant(t.id, () => intl(phone)) : hasNumber(phone) ? phone : "",
      business: a.businessName || t?.name || "", tenantId: a.tenantId, joinedAt: a.createdAt,
    });
  }
  for (const t of tenants) {
    withTenant(t.id, () => {
      for (const [key, kind] of [["agents", "agent"], ["installers", "installer"]] as const) {
        const list = getState(key)?.value;
        if (!Array.isArray(list)) continue;
        for (const r of list as Row[]) {
          if (!r || r.isDefault || NOT_YET.has(str(r.status))) continue;
          add({ id: `${t.id}:${str(r.id)}`, kind, name: str(r.name), phone: intl(rowPhone(r)), email: str(r.email), business: t.name, tenantId: t.id, joinedAt: isoDate(r.createdAt) });
        }
      }
    });
  }
  for (const app of listInstallerApps()) {
    if (app.status !== "approved") continue;
    const tenantId = listAccounts().find((a) => a.id === app.accountId)?.tenantId ?? "";
    const phone = tenants.some((t) => t.id === tenantId) ? withTenant(tenantId, () => intl(app.phone)) : app.phone;
    add({ id: app.id, kind: "installer", name: app.name, phone, email: app.email ?? "", business: app.business ?? "", tenantId, joinedAt: app.createdAt });
  }
  return rows.sort((a, b) => (b.joinedAt ?? "").localeCompare(a.joinedAt ?? ""));
}

const WELCOME: Record<ContactKind, (first: string, link: string) => string> = {
  owner: (first, link) => `Welcome to HotspotPro, ${first}! Join the HotspotPro business owners' WhatsApp group for updates and support: ${link}`,
  agent: (first, link) => `Hi ${first}, your agent account is ready. Join the HotspotPro agents' WhatsApp group for updates and support: ${link}`,
  installer: (first, link) => `Hi ${first}, your installer account is ready. Join the HotspotPro installers' WhatsApp group for updates and support: ${link}`,
};
const sending = new Set<string>();

/** Text one person their group's link. False when there is no link, no number, they already have it, or the text failed. */
export async function inviteToGroup(kind: ContactKind, phone: string, name: string): Promise<boolean> {
  const link = inviteLinks()[kind];
  if (!link || !hasNumber(phone)) return false;
  const person = phoneKey(phone);
  const key = inviteKey(kind, phone);
  const sent = platformSettings().groupInvites ?? {};
  if (sent[key] || sending.has(person) || CONTACT_KINDS.some((k) => sent[`${k}:${person}`]?.link === link)) return false;
  sending.add(person);
  try {
    const first = (name.trim() || "there").split(/\s+/)[0]!.slice(0, 30);
    if (!(await platformSms(phone, WELCOME[kind](first, link)))) return false;
    setPlatformSettings({ groupInvites: { ...(platformSettings().groupInvites ?? {}), [key]: { at: new Date().toISOString(), link } } });
    return true;
  } finally {
    sending.delete(person);
  }
}

/**
 * After a business saves its agents or installers: invite those whose account has just become ready
 * (added, or approved). Runs inside that business; never holds up the save.
 */
export function inviteNewStaff(tenantId: string, key: string, before: unknown, after: unknown) {
  const kind: ContactKind | null = key === "agents" ? "agent" : key === "installers" ? "installer" : null;
  if (!kind || !Array.isArray(after) || !inviteLinks()[kind]) return;
  const old = new Map((Array.isArray(before) ? (before as Row[]) : []).filter(Boolean).map((r) => [str(r.id), r]));
  const ready = (after as Row[]).filter((r) => {
    if (!r || r.isDefault || NOT_YET.has(str(r.status)) || OFF.has(str(r.status)) || !hasNumber(rowPhone(r))) return false;
    const was = old.get(str(r.id));
    return !was || NOT_YET.has(str(was.status)) || !hasNumber(rowPhone(was));
  });
  if (!ready.length) return;
  const people = ready.map((r) => ({ phone: intl(rowPhone(r)), name: str(r.name) }));
  void (async () => {
    for (const p of people) {
      // Texts cost the platform money: one business cannot set off more than this many an hour.
      if (limited(`group-invite|${tenantId}`, 30, 3_600_000)) break;
      await inviteToGroup(kind, p.phone, p.name);
    }
  })().catch((error) => console.error("[group invite]", error));
}

/** Super admin: text the link to these contacts, skipping anyone who already has it. */
export async function inviteContacts(ids: string[], by: string) {
  const wanted = new Set(ids);
  const links = inviteLinks();
  const seen = new Set<string>();
  let sent = 0, failed = 0;
  for (const c of contactBook()) {
    if (!wanted.has(c.id) || c.invitedAt || !c.phone || !links[c.kind] || seen.has(phoneKey(c.phone))) continue;
    if (sent + failed >= 500) break;
    seen.add(phoneKey(c.phone));
    const had = platformSettings().groupInvites ?? {};
    if (CONTACT_KINDS.some((k) => had[`${k}:${phoneKey(c.phone)}`]?.link === links[c.kind])) continue;
    if (await inviteToGroup(c.kind, c.phone, c.name)) sent++;
    else failed++;
  }
  addAudit({ type: "broadcast-sms", text: `${by} texted the WhatsApp group link to ${sent} contacts${failed ? `, ${failed} failed` : ""}`, actor: by });
  return { sent, failed };
}
