// Texts and emails to the super admin when a router, access point, link or switch of any business goes off or
// comes back. Everything that changed goes in one message, at most one every ten minutes, so an unstable
// device cannot use up the SMS credit. Something that went off and came back in between is left out.

import { platformSms } from "./installers";
import { mailConfig, sendMail } from "./mail";
import type { SmsSettings } from "./sms";
import { listAccounts, platformSettings, tenantData } from "./store";

const EVERY_MS = 10 * 60 * 1000;
/** A message that nobody accepted is tried again with the next one, this many times. */
const TRIES = 3;
const SITE = () => (process.env.HOTSPOTPRO_PUBLIC_URL || "https://hotspotpro-mu.vercel.app").replace(/\/+$/, "");
export type PlatformChange = { key: string; business: string; what: string; off: boolean };

const g = globalThis as unknown as { __hspSuperAlerts?: { waiting: Map<string, PlatformChange>; sentAt: number; failed: number } };
const mem = () => (g.__hspSuperAlerts ??= { waiting: new Map(), sentAt: 0, failed: 0 });

/** Who is told and how. On until switched off; `phone` is the super admin's own number unless another is saved. */
export function deviceAlertSettings() {
  const saved = platformSettings().deviceAlerts ?? {};
  const me = listAccounts().find((a) => a.role === "superadmin");
  const sms = (me ? tenantData(me.tenantId)?.state.smsSettings?.value : null) as SmsSettings | null;
  return {
    sms: saved.sms !== false, email: saved.email !== false,
    phone: saved.phone ?? me?.phone ?? "", emailTo: me?.email ?? "",
    smsReady: !!sms?.enabled && !!sms.gateway, emailReady: mailConfig().ready,
  };
}

export function queuePlatformChange(c: PlatformChange) {
  const { waiting } = mem();
  const before = waiting.get(c.key);
  // Off and back on (or the other way round) before it was sent: nothing changed.
  if (before && before.off !== c.off) waiting.delete(c.key);
  else waiting.set(c.key, c);
}

/** The words of one message. The text is kept short; the email lists everything. */
export function alertWords(list: PlatformChange[]) {
  const off = list.filter((c) => c.off), on = list.filter((c) => !c.off);
  const part = (items: PlatformChange[], word: string) => {
    if (!items.length) return "";
    const shown = items.slice(0, 3).map((c) => `${c.business.slice(0, 30)}: ${c.what.slice(0, 70)}`).join("; ");
    return ` ${word}: ${shown}${items.length > 3 ? ` and ${items.length - 3} more` : ""}.`;
  };
  const lines = (items: PlatformChange[], word: string) => (items.length ? [`${word}:`, ...items.map((c) => `- ${c.business}: ${c.what}`), ""] : []);
  return {
    sms: `HotspotPro.${part(off, "OFF")}${part(on, "Back ON")}`,
    subject: off.length === 1 ? `Off: ${off[0].what} (${off[0].business})` : off.length ? `${off.length} network devices are off` : on.length === 1 ? `Back on: ${on[0].what} (${on[0].business})` : `${on.length} network devices are back on`,
    email: [...lines(off, "Off"), ...lines(on, "Back on"), `See the networks: ${SITE()}/super-admin/network`, ""].join("\n"),
  };
}

/** Sends what is waiting, unless a message went out less than ten minutes ago. */
export async function sendPlatformAlerts(now = Date.now()) {
  const m = mem();
  if (!m.waiting.size || now - m.sentAt < EVERY_MS) return false;
  const list = [...m.waiting.values()];
  m.waiting.clear();
  const to = deviceAlertSettings();
  const words = alertWords(list);
  const jobs: Promise<boolean>[] = [];
  if (to.sms && to.smsReady && to.phone) jobs.push(platformSms(to.phone, words.sms));
  if (to.email && to.emailReady && to.emailTo) jobs.push(sendMail(to.emailTo, words.subject, words.email));
  if (!jobs.length) return false;
  m.sentAt = now;
  const sent = (await Promise.allSettled(jobs)).some((r) => r.status === "fulfilled" && r.value === true);
  if (sent) { m.failed = 0; return true; }
  m.failed += 1;
  if (m.failed >= TRIES) { m.failed = 0; return false; }
  // Not sent: keep it. What changed again meanwhile is settled the usual way.
  const newer = [...m.waiting.values()];
  m.waiting = new Map(list.map((c) => [c.key, c]));
  for (const c of newer) queuePlatformChange(c);
  return false;
}
