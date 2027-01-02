// Sends text messages through the gateway chosen in Settings → SMS.
//
// Supported: Arkesel, Hubtel and BulkClix (Ghana), Africa's Talking, BulkSMS Nigeria, InTouch (Rwanda), Keccel
// (DR Congo), and UGSMS, Pandora SMS and JulySMS (Uganda). Every attempt is kept in the SMS log.

import { region } from "./region";
import crypto from "node:crypto";
import { putBackSms, smsLeft, smsParts, takeSms } from "./smsCredit";
import { addSms, currentTenantId, getState, listAccounts, withTenant } from "./store";

export type SmsSettings = {
  enabled?: boolean; gateway?: string; senderId?: string;
  creds?: Record<string, { apiKey?: string; apiSecret?: string; username?: string }>;
};

/** The companies that work, and what each one needs from its account. The settings pages show the same list. */
export const SMS_GATEWAYS: Record<string, { name: string; user: boolean; secret: "apiKey" | "apiSecret" }> = {
  arkesel: { name: "Arkesel", user: false, secret: "apiKey" },
  hubtel: { name: "Hubtel", user: true, secret: "apiSecret" },
  africastalking: { name: "Africa's Talking", user: true, secret: "apiKey" },
  bulkclix: { name: "BulkClix", user: false, secret: "apiKey" },
  bulksmsnigeria: { name: "BulkSMS Nigeria", user: false, secret: "apiKey" },
  intouch: { name: "InTouch", user: true, secret: "apiSecret" },
  keccel: { name: "Keccel", user: false, secret: "apiKey" },
  ugsms: { name: "UGSMS", user: false, secret: "apiKey" },
  pandora: { name: "Pandora SMS", user: true, secret: "apiSecret" },
  julysms: { name: "JulySMS", user: true, secret: "apiSecret" },
};
/** BulkClix knows a sender by the long ID on its site, the others by a name of up to 11 letters. */
export const senderMax = (gateway: string) => (gateway === "bulkclix" ? 40 : 11);

/** Côte d'Ivoire, Benin and Congo: the 0 is part of the number, also when dialled from abroad. */
const KEEPS_ZERO = new Set(["225", "229", "242"]);
/** 0244123456 / +233244123456 / 233244123456 -> 233244123456. A number written with + or 00 keeps its own country. */
export function toInternational(phone: string, country = region().dialCode) {
  const digits = phone.replace(/[^0-9]/g, "");
  if (phone.trim().startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith(country)) return digits;
  if (digits.startsWith("0")) return country + (KEEPS_ZERO.has(country) ? digits : digits.slice(1));
  return country + digits;
}

const ARKESEL = (process.env.ARKESEL_API_URL || "https://sms.arkesel.com").replace(/\/+$/, "");
function parse(text: string): unknown {
  try { return JSON.parse(text) ?? {}; } catch { return {}; }
}
function arkeselProblem(status: number, message = "") {
  if (status === 401) return "Arkesel did not accept the API key. Copy it again from Arkesel.";
  if (status === 402) return "Your Arkesel SMS balance is finished, or it does not cover this country. Buy SMS on Arkesel.";
  return `Arkesel: ${message || `answered ${status}`}`.slice(0, 200);
}
/** SMS left on an Arkesel account. */
export async function arkeselBalance(apiKey: string): Promise<{ ok: boolean; sms?: string; detail: string }> {
  try {
    const response = await timedFetch(`${ARKESEL}/api/v2/clients/balance-details`, { headers: { "api-key": apiKey } });
    const answer = parse(await response.text()) as { status?: string; message?: string; data?: { sms_balance?: string | number } };
    if (!response.ok || answer.status !== "success") return { ok: false, detail: arkeselProblem(response.status, answer.message) };
    return { ok: true, sms: String(answer.data?.sms_balance ?? "0"), detail: "" };
  } catch {
    return { ok: false, detail: "Could not reach Arkesel. Try again in a minute." };
  }
}

async function timedFetch(url: string, init: RequestInit = {}, ms = 10_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

type Answer = { ok: true; detail: string } | { ok: false; why: string };
/** What went wrong, from the usual places a company writes it. */
function why(answer: Record<string, unknown>, status: number): string {
  const e = answer.error as { message?: unknown } | string | undefined;
  const words = [typeof e === "string" ? e : e?.message, answer.error_message, answer.message, answer.description, answer.response].find((x) => typeof x === "string" && x);
  if (words) return String(words);
  return status === 401 || status === 403 ? "it did not accept the key" : status === 402 ? "the balance is finished" : `it answered ${status}`;
}
type Call = { url: string; headers?: Record<string, string>; json?: unknown; form?: Record<string, string>; ms?: number; good: (a: Record<string, unknown>) => boolean };
type Send = { to: string; message: string; sender: string; /** The sender name the user typed, if any. */ own: string; user: string; secret: string };
const first = (v: unknown) => (Array.isArray(v) ? (v[0] ?? {}) : {}) as Record<string, unknown>;

/** The companies with a plain "send" address: what to post, and when the answer means it was sent. */
const CALLS: Record<string, (s: Send) => Call | string> = {
  bulkclix: (s) => !s.own ? "Add your BulkClix sender ID first." : {
    url: "https://api.bulkclix.com/api/v1/sms-api/send", headers: { "x-api-key": s.secret },
    json: { sender_id: s.own, message: s.message, recipients: [s.to] }, good: (a) => !!a.data,
  },
  bulksmsnigeria: (s) => ({
    url: "https://www.bulksmsnigeria.com/api/v2/sms", headers: { Authorization: `Bearer ${s.secret}` },
    json: { from: s.sender, to: s.to, body: s.message }, good: (a) => a.status === "success",
  }),
  intouch: (s) => ({
    url: "https://www.intouchsms.co.rw/api/sendsms/.json", headers: { Authorization: `Basic ${Buffer.from(`${s.user}:${s.secret}`).toString("base64")}` },
    form: { recipients: `+${s.to}`, sender: s.sender, message: s.message }, good: (a) => a.success === true,
  }),
  keccel: (s) => ({
    url: "https://api.keccel.com/sms/v2/message.asp",
    json: { token: s.secret, to: s.to, from: s.sender, message: s.message }, good: (a) => String(a.status).toUpperCase() === "SENT",
  }),
  ugsms: (s) => ({
    url: "https://www.ugsms.com/api/v2/sms/send", headers: { "X-API-Key": s.secret },
    json: { numbers: `+${s.to}`, message_body: s.message, ...(s.own ? { sender_id: s.sender } : {}) }, good: (a) => a.success === true,
  }),
  pandora: (s) => !/^256\d{9}$/.test(s.to) ? "Pandora SMS only texts numbers in Uganda." : {
    url: "https://www.sms.thepandoranetworks.com/API/send_sms/",
    form: { number: `0${s.to.slice(3)}`, message: s.message, username: s.user, password: s.secret, sender: s.sender, sender_id: s.sender, message_type: "Info", message_category: "bulk" }, good: (a) => a.success === true,
  },
  // It answers only after the networks did, which can take a while.
  julysms: (s) => ({
    url: "https://app.julysms.com/api/v1/sms/send", headers: { "Client-ID": s.user, "Client-Secret": s.secret }, ms: 40_000,
    json: { phone: s.to.startsWith("256") ? s.to : `+${s.to}`, message: s.message }, good: (a) => a.success === true && first(a.details).status !== "failed",
  }),
};
async function post(call: Call): Promise<Answer> {
  const response = await timedFetch(call.url, {
    method: "POST",
    headers: { Accept: "application/json", ...(call.json ? { "Content-Type": "application/json" } : {}), ...call.headers },
    body: call.json ? JSON.stringify(call.json) : new URLSearchParams(call.form),
  }, call.ms);
  const text = await response.text();
  const answer = parse(text) as Record<string, unknown>;
  if (response.ok && call.good(answer)) return { ok: true, detail: text.slice(0, 200) };
  const one = first(answer.details);
  return { ok: false, why: why(one.status === "failed" ? { ...answer, ...one } : answer, response.status).slice(0, 160) };
}

/** The super admin's own business: its SMS account sends the platform's texts and the SMS businesses bought. */
export const platformTenant = () => listAccounts().find((a) => a.role === "superadmin")?.tenantId ?? "";
/** SMS bought from the platform are used while the business has no SMS account of its own switched on. */
function creditHere(): string {
  const here = currentTenantId();
  const own = (getState("smsSettings")?.value as SmsSettings | undefined)?.enabled;
  return !own && here && here !== platformTenant() && smsLeft(here) > 0 ? here : "";
}

/** Can this business send texts: its own SMS account, or SMS it bought from the platform? */
export function smsReady(): boolean {
  if (ownSmsReady()) return true;
  const platform = platformTenant();
  return !!platform && !!creditHere() && withTenant(platform, ownSmsReady);
}

/** Is an SMS account switched on here, with a gateway that works and its key? */
export function ownSmsReady(): boolean {
  const s = (getState("smsSettings")?.value ?? {}) as SmsSettings;
  const c = s.creds?.[s.gateway ?? ""] ?? {};
  const g = Object.hasOwn(SMS_GATEWAYS, s.gateway ?? "") ? SMS_GATEWAYS[s.gateway!] : undefined;
  return !!s.enabled && !!g && !!c[g.secret] && (!g.user || !!c.username) && (s.gateway !== "bulkclix" || !!s.senderId);
}

export async function sendSms(to: string, message: string, meta: { agentId?: string; /** An approved sender name for a text that goes out through the platform's account. */ sender?: string; /** What the log shows instead of a number the business may not see. */ shownTo?: string; /** What the log keeps when the text holds something private. */ shownText?: string } = {}): Promise<{ ok: boolean; detail: string }> {
  const settings = (getState("smsSettings")?.value ?? {}) as SmsSettings;
  const keep = (gateway: string, status: Tried["status"], detail: string) => {
    addSms({ id: crypto.randomUUID(), to: meta.shownTo ?? to, text: meta.shownText ?? message, gateway: gateway || "none", status, detail: meta.shownTo ? detail.replace(/\d{6,}/g, "…") : detail, createdAt: new Date().toISOString(), ...(meta.agentId ? { agentId: meta.agentId } : {}) });
    return { ok: status === "sent", detail };
  };

  const buyer = creditHere();
  if (buyer) {
    const platform = platformTenant();
    if (!platform || !withTenant(platform, ownSmsReady)) return keep("hotspotpro", "failed", "HotspotPro cannot send texts right now. Your SMS are kept.");
    const parts = smsParts(message);
    if (!takeSms(buyer, parts)) return keep("hotspotpro", "failed", `This text needs ${parts} SMS and you have ${smsLeft(buyer)} left. Buy more in Settings → Messages & alerts.`);
    // Written with its country code here: the platform's business may be in another country.
    const number = `+${toInternational(to)}`;
    let r: Tried = { status: "failed", detail: "" };
    try {
      r = await withTenant(platform, () => deliver(from(getState("smsSettings")?.value, meta.sender), number, message));
    } finally {
      if (r.status !== "sent") putBackSms(buyer, parts);
    }
    // What the company answered is about the platform's account, not the business's.
    if (r.status !== "sent") { console.warn("[sms] bought SMS not sent:", r.detail.replace(/\d{6,}/g, "…")); return keep("hotspotpro", "failed", "The text was not accepted. Check the number. Your SMS are kept."); }
    return keep("hotspotpro", "sent", `${parts} SMS used, ${smsLeft(buyer)} left.`);
  }
  if (!settings.enabled) return keep(settings.gateway ?? "", "skipped", "SMS is switched off in Settings → SMS.");
  const r = await deliver(from(settings, meta.sender), to, message);
  return keep(settings.gateway ?? "", r.status, r.detail);
}

const from = (settings: unknown, sender?: string): SmsSettings => ({ ...((settings ?? {}) as SmsSettings), ...(sender ? { senderId: sender } : {}) });

type Tried = { status: "sent" | "failed" | "skipped"; detail: string };
/** One text through one SMS account. The country code is that of the business it runs in. */
async function deliver(settings: SmsSettings, to: string, message: string): Promise<Tried> {
  const gateway = settings.gateway ?? "";
  const creds = settings.creds?.[gateway] ?? {};
  const record = (status: Tried["status"], detail: string): Tried => ({ status, detail });
  const sender = (settings.senderId || "HotspotPro").slice(0, 11);

  try {
    if (gateway === "hubtel") {
      if (!creds.username || !creds.apiSecret) return record("failed", "Hubtel Client ID / Secret are missing.");
      const params = new URLSearchParams({
        clientid: creds.username, clientsecret: creds.apiSecret, from: sender, to: toInternational(to), content: message,
      });
      const response = await timedFetch(`https://smsc.hubtel.com/v1/messages/send?${params}`);
      const body = await response.text();
      return response.ok ? record("sent", body.slice(0, 200)) : record("failed", `Hubtel answered ${response.status}: ${body.slice(0, 200)}`);
    }
    if (gateway === "arkesel") {
      if (!creds.apiKey) return record("failed", "The Arkesel API key is missing.");
      const number = toInternational(to);
      const response = await timedFetch(`${ARKESEL}/api/v2/sms/send`, {
        method: "POST",
        headers: { "api-key": creds.apiKey, "Content-Type": "application/json" },
        // Arkesel wants a use_case for Nigerian numbers.
        body: JSON.stringify({ sender, message, recipients: [number], ...(number.startsWith("234") ? { use_case: "promotional" } : {}) }),
      });
      const text = await response.text();
      const answer = parse(text) as { status?: string; message?: string; data?: Record<string, unknown>[] };
      if (!response.ok || answer.status !== "success") return record("failed", arkeselProblem(response.status, answer.message));
      // A number it cannot text comes back in a "success" answer as { "invalid numbers": [...] } and no recipient.
      if (Array.isArray(answer.data) && !answer.data.some((d) => d?.recipient)) return record("failed", "Arkesel says this number is not valid.");
      return record("sent", text.slice(0, 200));
    }
    if (gateway === "africastalking") {
      if (!creds.username || !creds.apiKey) return record("failed", "Africa's Talking username / API key are missing.");
      const host = creds.username === "sandbox" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
      const form = new URLSearchParams({ username: creds.username, to: `+${toInternational(to)}`, message });
      if (settings.senderId) form.set("from", settings.senderId);
      const response = await timedFetch(`https://${host}/version1/messaging`, {
        method: "POST",
        headers: { apiKey: creds.apiKey, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      });
      const body = await response.text();
      return response.ok ? record("sent", body.slice(0, 200)) : record("failed", `Africa's Talking answered ${response.status}: ${body.slice(0, 200)}`);
    }
    const g = Object.hasOwn(CALLS, gateway) ? SMS_GATEWAYS[gateway] : undefined;
    if (g) {
      const secret = creds[g.secret];
      if (!secret || (g.user && !creds.username)) return record("failed", `The ${g.name} keys are missing.`);
      const call = CALLS[gateway]({ to: toInternational(to), message, sender, own: settings.senderId ?? "", user: creds.username ?? "", secret });
      if (typeof call === "string") return record("failed", call);
      const r = await post(call);
      return r.ok ? record("sent", r.detail) : record("failed", `${g.name}: ${r.why}`);
    }
    return record("failed", `The "${gateway || "no"}" gateway is not connected. Choose another SMS company.`);
  } catch (error) {
    return record("failed", `Could not reach the SMS gateway: ${(error as Error).message}`);
  }
}
