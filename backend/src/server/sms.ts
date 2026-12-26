// Sends text messages through the gateway chosen in Settings → SMS.
//
// Supported: Arkesel, Hubtel (Ghana) and Africa's Talking. Mambo SMS and JulySMS are
// listed in the settings but not connected yet — a message to them is logged
// as "failed: not supported". Every attempt is kept in the SMS log.

import { region } from "./region";
import crypto from "node:crypto";
import { addSms, getState } from "./store";

export type SmsSettings = {
  enabled?: boolean; gateway?: string; senderId?: string;
  creds?: Record<string, { apiKey?: string; apiSecret?: string; username?: string }>;
};

/** 0244123456 / +233244123456 / 233244123456 -> 233244123456. A number written with + or 00 keeps its own country. */
export function toInternational(phone: string, country = region().dialCode) {
  const digits = phone.replace(/[^0-9]/g, "");
  if (phone.trim().startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith(country)) return digits;
  if (digits.startsWith("0")) return country + digits.slice(1);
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

async function timedFetch(url: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Is an SMS account switched on here, with a gateway that works and its key? */
export function smsReady(): boolean {
  const s = (getState("smsSettings")?.value ?? {}) as SmsSettings;
  const c = s.creds?.[s.gateway ?? ""] ?? {};
  if (!s.enabled) return false;
  return s.gateway === "arkesel" ? !!c.apiKey : s.gateway === "hubtel" ? !!c.username && !!c.apiSecret : s.gateway === "africastalking" ? !!c.username && !!c.apiKey : false;
}

export async function sendSms(to: string, message: string, meta: { agentId?: string; /** What the log shows instead of a number the business may not see. */ shownTo?: string } = {}): Promise<{ ok: boolean; detail: string }> {
  const settings = (getState("smsSettings")?.value ?? {}) as SmsSettings;
  const gateway = settings.gateway ?? "";
  const creds = settings.creds?.[gateway] ?? {};
  const record = (status: "sent" | "failed" | "skipped", detail: string) => {
    addSms({ id: crypto.randomUUID(), to: meta.shownTo ?? to, text: message, gateway: gateway || "none", status, detail: meta.shownTo ? detail.replace(/\d{6,}/g, "…") : detail, createdAt: new Date().toISOString(), ...(meta.agentId ? { agentId: meta.agentId } : {}) });
    return { ok: status === "sent", detail };
  };

  if (!settings.enabled) return record("skipped", "SMS is switched off in Settings → SMS.");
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
    return record("failed", `The "${gateway || "no"}" gateway is not connected yet. Use Arkesel, Hubtel or Africa's Talking.`);
  } catch (error) {
    return record("failed", `Could not reach the SMS gateway: ${(error as Error).message}`);
  }
}
