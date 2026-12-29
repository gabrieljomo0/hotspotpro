// "Forgot password" for the people who work in a business: its agents and its system users.
//
// They get a one-hour link by text or email. When nothing can be sent, or the owner does not let this agent change
// their own password, the owner's bell says so and the owner gives them a new password.
//
// The link carries who it is for and is signed together with the password it replaces, so it works once and nothing
// has to be kept in lists that other people can read.

import crypto from "node:crypto";
import { deriveKey, hashPasswordAsync, safeEqual } from "./auth";
import { recordAgentActivity } from "./agentActivity";
import { ringOwner } from "./bellAlerts";
import { scanAll } from "./directory";
import { platformSms, platformSmsReady } from "./installers";
import { limited } from "./limit";
import { mailConfig, sendMail } from "./mail";
import { said } from "./ownerTexts";
import { sendSms, smsReady } from "./sms";
import { addAudit, getState, getTenant, phoneTail, setState, withTenant, type TenantRecord } from "./store";

type Kind = "agent" | "staff";
type Row = { id: string; name?: string; email?: string | null; phone?: string | null; whatsapp?: string | null; password?: string | null; status?: string; isOwner?: boolean; isDefault?: boolean; permissions?: Record<string, string>; [k: string]: unknown };
export type Member = { tenant: TenantRecord; row: Row; kind: Kind };

const KEY = { agent: "agents", staff: "systemUsers" } as const;
const LINK_MS = 60 * 60_000;
const HOUR = 60 * 60_000, DAY = 24 * HOUR;
/** The platform pays for at most this many reset texts for one business in a day. */
const PLATFORM_DAILY = 10;

const usable = (m: Member) => m.tenant.status === "active" && !!m.row.password && (m.row.status ?? "Active") === "Active" && !(m.kind === "staff" ? m.row.isOwner : m.row.isDefault);

/** Everybody who signs in with this email or phone (one person can sell for two businesses). */
export function findMembers(login: string, agentId?: string): Member[] {
  const mail = login.includes("@") ? login.toLowerCase() : "";
  const tail = mail ? "" : phoneTail(login);
  if (!agentId && !mail && !tail) return [];
  const same = (r: Row) => (mail ? String(r.email ?? "").toLowerCase() === mail : [r.phone, r.whatsapp].some((p) => phoneTail(String(p ?? "")) === tail));
  const from = (kind: Kind) => scanAll<Row>(KEY[kind]).map((f) => ({ ...f, kind }));
  const all = agentId ? from("agent").filter((m) => m.row.id === agentId) : [...from("staff"), ...from("agent")].filter((m) => same(m.row));
  return all.filter(usable).slice(0, 3);
}

const sign = (body: string, password: string) => crypto.createHmac("sha256", deriveKey("member-reset")).update(`${body}|${password}`).digest("base64url");

export function memberToken(m: Member, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify([m.tenant.id, m.kind, m.row.id, now + LINK_MS])).toString("base64url");
  return `m.${body}.${sign(body, m.row.password ?? "")}`;
}

export function memberByToken(token: string, now = Date.now()): Member | null {
  const [mark, body, mac] = token.split(".");
  if (mark !== "m" || !body || !mac || token.length > 1000) return null;
  try {
    const [tenantId, kind, id, until] = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as [string, Kind, string, number];
    const tenant = getTenant(tenantId);
    if (!tenant || !(kind in KEY) || !(until > now)) return null;
    const rows = withTenant(tenantId, () => getState(KEY[kind])?.value);
    const row = Array.isArray(rows) ? (rows as Row[]).find((r) => r?.id === id) : undefined;
    const member = row && { tenant, row, kind };
    return member && usable(member) && safeEqual(mac, sign(body, row.password ?? "")) ? member : null;
  } catch {
    return null;
  }
}

/** Send the link, or tell the owner. Returns how it went (for the audit and the tests). */
export async function askMemberReset(m: Member, site: string, viaEmail: boolean): Promise<"sms" | "email" | "owner"> {
  const { tenant, row, kind } = m;
  const name = said(row.name, 40) || "there", business = said(tenant.name, 30) || "HotspotPro";
  const allowed = kind === "staff" || (row.permissions?.["settings.changePassword"] ?? "Allowed") === "Allowed";
  const link = `${site}/set-password?t=${encodeURIComponent(memberToken(m))}&reset=1`;
  const phone = String(row.phone || row.whatsapp || "");
  const email = async () =>
    mailConfig().ready && !!row.email &&
    (await sendMail(row.email, `Choose a new password for ${business}`,
      `Hello ${name.split(" ")[0]},\n\nSomeone asked to reset your password for ${business} on HotspotPro.\nChoose a new password here (the link works for one hour):\n${link}\n\nIf it was not you, ignore this email. Your password has not changed.\n`));
  const sms = async () => {
    if (!phoneTail(phone)) return false;
    const text = `${business}: choose a new password here (works for 1 hour): ${link}`;
    if (withTenant(tenant.id, smsReady)) return (await withTenant(tenant.id, () => sendSms(phone, text, { shownText: text.replace(link, "(private link)") }))).ok;
    return platformSmsReady() && !limited(`member-reset-sms|${tenant.id}`, PLATFORM_DAILY, DAY) && (await platformSms(phone, text));
  };
  let how: "sms" | "email" | "owner" = "owner";
  if (allowed) {
    for (const way of viaEmail ? (["email", "sms"] as const) : (["sms", "email"] as const)) {
      if (await (way === "email" ? email() : sms()).catch(() => false)) { how = way; break; }
    }
  }
  if (how === "owner" && !limited(`member-reset-bell|${tenant.id}|${row.id}`, 1, HOUR)) {
    withTenant(tenant.id, () =>
      ringOwner("passwordForgotten", kind === "agent"
        ? `${name} forgot their password. Open Agents, choose ${name}, then Reset password, and send them the new one.`
        : `${name} forgot their password. Open Settings, System Users, and give them a new one.`));
  }
  addAudit({ type: "password-reset-requested", text: `${name} (${kind === "agent" ? "agent" : "system user"}) forgot their password: ${how === "owner" ? "the owner was told" : `link sent by ${how === "sms" ? "SMS" : "email"}`}`, tenantId: tenant.id, actor: row.email || phone });
  return how;
}

/** Save the new password and sign them out everywhere. The link stops working because the old password is gone. */
export async function saveMemberPassword(token: string, password: string): Promise<boolean> {
  const passwordHash = await hashPasswordAsync(password);
  const m = memberByToken(token); // looked up after the wait: a link used twice at once still counts once
  if (!m) return false;
  // To the second, like a sign-in's own time, so signing in with the new password at once works.
  const signedOutAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  withTenant(m.tenant.id, () => {
    const rows = getState(KEY[m.kind])!.value as Row[];
    const change = m.kind === "agent" ? { password: passwordHash, forcedLogoutAt: signedOutAt, hasChangedDefaultPassword: true } : { password: passwordHash, signedOutAt };
    setState(KEY[m.kind], rows.map((r) => (r?.id === m.row.id ? { ...r, ...change } : r)), "server");
    if (m.kind === "agent") {
      try { recordAgentActivity(m.row.id, "Password", "Chose a new password from a reset link"); } catch (error) { console.error("[agent activity]", error); }
    }
  });
  addAudit({ type: "password-reset", text: `${said(m.row.name) || "A user"} chose a new password from a reset link`, tenantId: m.tenant.id, actor: m.row.email || String(m.row.phone ?? "") });
  return true;
}
