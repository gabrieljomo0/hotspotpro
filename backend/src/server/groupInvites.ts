// Super admin -> Contacts: everyone with an account, with their name, number and email, and the WhatsApp
// group invitation that is texted to them when the account is created.
//
// WhatsApp does not let an app add people to a group, so each person gets the group's invite link by SMS
// (the super admin's own gateway) and joins with it. No link saved in Settings = nothing is sent.
//   Business owner: at sign-up, or when an installer hands the business over.
//   Agent: when the business approves them (not when they only apply).
//   Installer: when they apply, when a business adds them, or when the super admin certifies them.
// Each person is texted once per kind of account, and never twice with the same link.

import { cleanGroupLink, phoneKey } from "./community";
import { listInstallerApps } from "./certifiedInstallers";
import { platformSms } from "./installers";
import { limited } from "./limit";
import { sendMail, sendWelcomeEmail } from "./mail";
import { toInternational } from "./sms";
import { sendWhatsApp, whatsappReady, whatsappSettings } from "./whatsappSend";
import { addAudit, getState, getTenant, listAccounts, listTenants, platformSettings, setPlatformSettings, withTenant } from "./store";

export type ContactKind = "owner" | "agent" | "installer";
export const CONTACT_KINDS: ContactKind[] = ["owner", "agent", "installer"];
/** Everyone who is greeted when their account is created: also learners (courses) and shop customers. They have no group of their own. */
export type WelcomeKind = ContactKind | "applicant" | "learner" | "customer";
export const WELCOME_KINDS: WelcomeKind[] = [...CONTACT_KINDS, "applicant", "learner", "customer"];
/** The group a welcome invites to. Somebody who applies as an installer joins the installers. */
export const groupKind = (kind: WelcomeKind): ContactKind | undefined => (kind === "applicant" ? "installer" : CONTACT_KINDS.find((k) => k === kind));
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

/** The invite link each kind of account is sent. Business owners join the installers' group, unless a group of their own is saved. */
export function inviteLinks(): Record<ContactKind, string> {
  const p = platformSettings();
  return { owner: cleanGroupLink(p.ownersGroupLink) || cleanGroupLink(p.installersGroupLink), agent: cleanGroupLink(p.agentsGroupLink), installer: cleanGroupLink(p.installersGroupLink) };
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
      business: t?.name || a.businessName || "", tenantId: a.tenantId, joinedAt: a.createdAt,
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

/** "installers' " for the installers' group; nothing for another one. */
const groupName = (link: string) => (link && link === inviteLinks().installer ? "installers' " : "");
const WELCOME: Record<ContactKind, (first: string, link: string) => string> = {
  owner: (first, link) => `Welcome to HotspotPro, ${first}! Join our ${groupName(link)}WhatsApp group for updates and support: ${link}`,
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
    const first = name.trim().split(/\s+/)[0]!.slice(0, 30);
    const text = WELCOME[kind](first || "{name}", link);
    if (!(await platformSms(phone, first ? text : fill(text, "", "")))) return false;
    setPlatformSettings({ groupInvites: { ...(platformSettings().groupInvites ?? {}), [key]: { at: new Date().toISOString(), link } } });
    return true;
  } finally {
    sending.delete(person);
  }
}

export type Welcome = { sms: boolean; email: boolean; text: string };
export const WELCOME_TEXT: Record<WelcomeKind, string> = {
  owner: "Congratulations {name}! Your HotspotPro business account is created. You can now add a router and start your WiFi business. Thank you for joining us.",
  agent: "Hi {name}, your agent account with {business} is ready.",
  installer: "Hi {name}, your HotspotPro installer account is ready.",
  applicant: "Hi {name}, we have received your application to be a HotspotPro installer. Thank you. We will contact you soon.",
  learner: "Hi {name}, your HotspotPro learning account is ready. Sign in any time to continue your courses.",
  customer: "Hi {name}, your HotspotPro Shop account is ready. We will tell you here about your orders.",
};
/** People who open the account themselves get the text unless the super admin switched it off; agents and installers are added by a business, so theirs starts off. */
const SMS_AT_FIRST = new Set<WelcomeKind>(["owner", "applicant", "learner", "customer"]);
/** What each kind of new account is sent. Owners have always had the email. */
export function welcomeSettings(): Record<WelcomeKind, Welcome> {
  const saved = platformSettings().welcome ?? {};
  return Object.fromEntries(WELCOME_KINDS.map((k) => [k, saved[k] ?? { sms: SMS_AT_FIRST.has(k), email: k === "owner", text: WELCOME_TEXT[k] }])) as Record<WelcomeKind, Welcome>;
}
/** Names are typed by strangers: nothing in them can turn into a web address inside our message. */
const plain = (v: string, max: number) => v.replace(/[<>/\\:]|\.(?=\S)/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Somebody who signed up with only an email or phone has no name yet: the words around it go too ("Welcome to HotspotPro!"). */
export const fill = (text: string, name: string, business: string) => {
  const first = plain(name, 60).split(" ")[0], shop = plain(business, 40);
  const named = first ? text.replaceAll("{name}", first) : text.replace(/,?\s*\{name\}/g, "").replace(/^[\s,!.]+/, "");
  return (shop ? named : named.replace(/ (?:for|with|at) \{business\}/g, "")).replaceAll("{business}", shop || "HotspotPro");
};

/** The welcome as somebody called Kofi would get it, for the super admin's test. */
export function welcomeSample(kind: WelcomeKind, text = "") {
  const group = groupKind(kind), link = group ? inviteLinks()[group] : "";
  return fill(text || welcomeSettings()[kind].text, "Kofi", "Kofi WiFi") + (link ? ` Join our ${groupName(link)}WhatsApp group: ${link}` : "");
}

/**
 * Greet a new account: the super admin's welcome by SMS and email (each only if switched on), with the
 * WhatsApp group link in the same text. With the welcome text off, the group link still goes by itself.
 */
export async function welcomeAccount(kind: WelcomeKind, who: { phone: string; email: string; name: string; business: string }): Promise<{ sms: boolean; email: boolean }> {
  const w = welcomeSettings()[kind];
  const text = fill(w.text, who.name, who.business);
  const group = groupKind(kind);
  const link = group ? inviteLinks()[group] : "";
  const done = (key: string) => !!platformSettings().welcomed?.[key];
  const mark = (key: string) => setPlatformSettings({ welcomed: { ...(platformSettings().welcomed ?? {}), [key]: new Date().toISOString() } });

  let sms = false;
  const person = phoneKey(who.phone), smsKey = `sms:${kind}:${person}`;
  if (!w.sms) sms = !!group && (await inviteToGroup(group, who.phone, who.name));
  // Anyone can type a number on the public forms, and each text costs the platform.
  else if ((!group || kind === "applicant") && limited("welcome-public", 100, 3_600_000)) sms = false;
  else if (hasNumber(who.phone) && !done(smsKey) && !sending.has(person)) {
    sending.add(person);
    try {
      const sent = platformSettings().groupInvites ?? {};
      // Somebody who applies gets the installers' link again even if their business account was sent it.
      const withLink = !!link && (kind === "applicant" || !CONTACT_KINDS.some((k) => sent[`${k}:${person}`]?.link === link));
      const wa = whatsappReady("welcome") && (await sendWhatsApp("welcome", who.phone, { name: plain(who.name, 60).split(" ")[0] || "there", business: plain(who.business, 40) || "HotspotPro" })).ok;
      const texted = (!wa || withLink || whatsappSettings().alsoSms) && (await platformSms(who.phone, withLink ? `${text} Join our ${groupName(link)}WhatsApp group: ${link}` : text));
      sms = wa || texted;
      if (sms) {
        mark(smsKey);
        if (withLink && texted) setPlatformSettings({ groupInvites: { ...(platformSettings().groupInvites ?? {}), [`${group}:${person}`]: { at: new Date().toISOString(), link } } });
      }
    } finally {
      sending.delete(person);
    }
  }

  let email = false;
  const address = who.email.trim().toLowerCase(), mailKey = `mail:${kind}:${address}`;
  if (w.email && address && !done(mailKey)) {
    const message = link ? `${text}\n\nJoin our ${groupName(link)}WhatsApp group: ${link}` : text;
    email = kind === "owner" ? await sendWelcomeEmail(address, plain(who.name, 60) || "there", message) : await sendMail(address, "Your account is ready", `${message}\n`);
    if (email) mark(mailKey);
  }
  return { sms, email };
}

/**
 * After a business saves its agents or installers: invite those whose account has just become ready
 * (added, or approved). Runs inside that business; never holds up the save.
 */
export function inviteNewStaff(tenantId: string, key: string, before: unknown, after: unknown) {
  const kind: ContactKind | null = key === "agents" ? "agent" : key === "installers" ? "installer" : null;
  if (!kind || !Array.isArray(after)) return;
  const w = welcomeSettings()[kind];
  if (!inviteLinks()[kind] && !w.sms && !w.email) return;
  const old = new Map((Array.isArray(before) ? (before as Row[]) : []).filter(Boolean).map((r) => [str(r.id), r]));
  const business = getTenant(tenantId)?.name ?? "";
  const people = (after as Row[]).flatMap((r) => {
    if (!r || r.isDefault || NOT_YET.has(str(r.status)) || OFF.has(str(r.status))) return [];
    const was = old.get(str(r.id));
    const isNew = !was || NOT_YET.has(str(was.status));
    const phone = intl(rowPhone(r)), email = isNew ? str(r.email) : "";
    // Someone already here only counts when they have just been given a number.
    if (isNew ? !phone && !email : !phone || hasNumber(rowPhone(was))) return [];
    return [{ phone, email, name: str(r.name), business }];
  });
  if (!people.length) return;
  void (async () => {
    for (const p of people) {
      // Texts cost the platform money: one business cannot set off more than this many an hour.
      if (limited(`group-invite|${tenantId}`, 30, 3_600_000)) break;
      await welcomeAccount(kind, p);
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
