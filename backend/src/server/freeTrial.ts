// The Free Trial button on the customer's login page (Captive Portal -> Ads & Free Trial): one short voucher
// from the package marked "Free trial", locked to the phone that asked, so many times per phone as was set.
// With "Phone verification" a code is texted first. Who had one is kept in "freeTrials" (written here only).

import crypto from "node:crypto";
import { addVoucher, list, logActivity, normalizeMac, type Pkg, routerAllowsPackage, uniqueCode } from "./packages";
import { senderNameFor } from "./senderName";
import { sendSms } from "./sms";
import { currentTenantId, getState, setState } from "./store";

export type TrialSettings = { button: string; top: boolean; verifyPhone: boolean; perDevice: number; again: boolean; blocked: string };
type Asked = Record<string, number[]>;

export const COOLDOWN_MS = 24 * 3600_000;
const CODE_MS = 10 * 60_000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export const trialPackage = (routerIp: string | null) => list<Pkg & { freeTrial?: boolean }>("packages").find((p) => p?.freeTrial === true && routerAllowsPackage(p, routerIp)) ?? null;

/** What was set for this router, or null when it is off or there is no free trial package to give. */
export function trialSettings(config: Record<string, unknown>, routerIp: string | null): TrialSettings | null {
  if (config.freeTrialEnabled !== true || !trialPackage(routerIp)) return null;
  const n = Math.floor(Number(config.freeTrialsPerDevice));
  return {
    button: text(config.freeTrialButtonText, 40) || "Free trial",
    top: config.freeTrialButtonPosition === "Top",
    verifyPhone: config.freeTrialMode === "Phone verification",
    perDevice: n >= 1 ? n : 1,
    again: config.freeTrialCooldownEnabled === true,
    blocked: text(config.freeTrialBlockMessage, 240) || "You have already used your free trial on this phone.",
  };
}

const waiting = new Map<string, { code: string; until: number; tries: number }>();
type Answer = { ok: true; code: string } | { ok: true; sent: true } | { ok: false; status: number; message: string };
const no = (status: number, message: string): Answer => ({ ok: false, status, message });

export async function askTrial(s: TrialSettings, input: { mac: string; phone?: string; code?: string; routerIp: string | null; businessName: string }, now = Date.now()): Promise<Answer> {
  const pkg = trialPackage(input.routerIp);
  if (!pkg) return no(404, "There is no free trial here now.");
  const mac = normalizeMac(input.mac);
  if (!mac) return no(400, "Your phone could not be recognised. Turn the WiFi off and on, open this page again and try once more.");
  const phone = text(input.phone, 20).replace(/[^0-9+]/g, "");
  if (s.verifyPhone && phone.replace(/\D/g, "").length < 9) return no(400, "Enter your phone number to get a code.");
  // The last 9 digits, so 024... and +23324... are the same phone.
  const keys = [mac, ...(s.verifyPhone ? [`p${phone.replace(/\D/g, "").slice(-9)}`] : [])];
  const had = () => {
    const all = (getState("freeTrials")?.value ?? {}) as Asked;
    return Math.max(...keys.map((k) => (all[k] ?? []).filter((t) => !s.again || now - t < COOLDOWN_MS).length));
  };
  const refused = () => no(403, s.again ? "You have used your free trial. You can have another one 24 hours after it." : s.blocked.replace(/@company_name/g, input.businessName));
  if (had() >= s.perDevice) return refused();

  if (s.verifyPhone) {
    const key = `${currentTenantId()}|${keys[1]}`;
    const want = waiting.get(key);
    if (!input.code) {
      const code = String(crypto.randomInt(1000, 10_000));
      const sent = await sendSms(phone, `${senderNameFor(input.routerIp)}: your free WiFi code is ${code}.`);
      if (!sent.ok) return no(502, "The code could not be sent. Please ask the attendant.");
      if (waiting.size > 5000) waiting.clear();
      waiting.set(key, { code, until: now + CODE_MS, tries: 0 });
      return { ok: true, sent: true };
    }
    if (!want || want.until < now || want.tries >= 5) return no(400, "That code has expired. Ask for a new one.");
    want.tries += 1;
    if (want.code !== input.code.trim()) return no(400, "That code is not right. Try again.");
    waiting.delete(key);
  }

  const code = uniqueCode();
  const owner = list<{ id: string; isDefault?: boolean }>("agents").find((a) => a?.isDefault)?.id ?? "";
  addVoucher({
    code, password: null, packageName: pkg.name, status: "Used", delivery: "Online", saleType: "Free Trial",
    usedByCustomerId: null, redeemerPhone: s.verifyPhone ? phone : null, generatedAt: new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), generatedAtMs: now,
    usedAtMs: now, agentId: owner, batchId: null, serverIssuedMs: now, soldPrice: 0, boundMac: mac,
  });
  const all = (getState("freeTrials")?.value ?? {}) as Asked;
  const next = { ...all };
  for (const k of keys) next[k] = [...(all[k] ?? []), now].slice(-20);
  setState("freeTrials", next, "server");
  logActivity(`Free trial ${code} given on the login page.`, "Voucher", input.routerIp, now);
  return { ok: true, code };
}
