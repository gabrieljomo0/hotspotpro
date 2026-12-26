// Wishing customers by SMS: on a holiday from the calendar (holidays.ts), or with an offer. A business writes to
// the customers whose numbers it has (typed on the login page, or given when a voucher was texted). It pays with its own SMS account, so nothing goes out by itself unless the owner switched a day on.
//
// It is a premium feature (pricing.ts, "wishes"). Only the business's own customers can be chosen: people who used
// its vouchers, and people who bought online from it. The numbers of online buyers are kept by the platform: the
// business sees only how many there are. A holiday greeting goes to all of them, anything else only to those who
// ticked "Send me offers".
//
// A business can also show its wish on its own login page (portalWish below).

import crypto from "node:crypto";
import type { Session } from "./auth";
import { customerContacts, phoneKey } from "./community";
import { comingHolidays, holidaySettings, localDay } from "./holidays";
import { businessPhone, list, logActivity } from "./packages";
import { localMinutes, region } from "./region";
import { sendSms, smsReady } from "./sms";
import { mayUse } from "./pricing";
import { staffOf, staffPerms, staffRoleOf } from "./staff";
import { currentTenantId, getState, getTenant, setState } from "./store";

export const MAX_RECIPIENTS = 5000;
const SENDS = "greetingSends", AUTO = "greetingAuto", STOPPED = "offerOptOuts";

/** The super admin lets businesses text their customers from here (on unless switched off). */
export const greetingsAllowed = () => holidaySettings().smsOff !== true;

/** Bought, given or part of Pro. */
export const wishesOn = () => mayUse(currentTenantId(), "wishes");

// ---- the wish on the business's own login page ----
const WISH = "portalWish";
export type PortalWish = { on: boolean; title: string; message: string; sticker: string; effect?: string; /** Last day it shows, 2026-12-31. */ until: string; updatedAt: string };
export const portalWish = (): PortalWish | null => (getState(WISH)?.value as PortalWish | undefined) ?? null;

export function setPortalWish(b: Record<string, unknown>): string | null {
  const old = portalWish();
  if (b.on !== true) {
    if (old) setState(WISH, { ...old, on: false }, "server");
    return null;
  }
  const words = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const title = words(b.title, 80), message = words(b.message, 300), until = String(b.until ?? "");
  const sticker = /^\p{Extended_Pictographic}/u.test(String(b.sticker ?? "")) ? String(b.sticker).slice(0, 16) : "";
  if (!title && !message) return "Write the wish first.";
  if (!/^\d{4}-\d\d-\d\d$/.test(until) || Number.isNaN(Date.parse(until))) return "Choose the last day it shows.";
  if (until < localDay(Date.now(), region().timezone)) return "The last day is already over.";
  const effect = ["snow", "confetti", "hearts"].find((e) => e === b.effect);
  setState(WISH, { on: true, title, message, sticker, ...(effect ? { effect } : {}), until, updatedAt: new Date().toISOString() } satisfies PortalWish, "server");
  return null;
}
/** What this business's login page shows now, or null. */
export function liveWish(now = Date.now()) {
  const w = portalWish();
  if (!w?.on || !wishesOn() || !greetingsAllowed() || localDay(now, region().timezone) > w.until) return null;
  return { id: "own-wish", title: fill(w.title), message: fill(w.message), updatedAt: w.updatedAt, kind: "greeting" as const, display: "popup" as const, dismissible: true, sticker: w.sticker || undefined, effect: w.effect as "snow" | "confetti" | "hearts" | undefined };
}

/** The owner, and system users who may change settings: texts cost the business money. */
export function mayGreet(session: Session | null | undefined): session is Session {
  if (!session || session.role !== "admin" || session.ro) return false;
  if (!session.st) return true;
  const staff = staffOf(session);
  return !!staff && (staffRoleOf(staff) === "administrator" || staffPerms(staff).settings === true);
}

export type Customer = { key: string; phone: string; packageName: string; lastAtMs: number; stopped: boolean };
export type Send = {
  id: string; at: string; kind: "greeting" | "promo"; text: string; /** Holiday and year, e.g. christmas-2026. */ holiday?: string; auto?: boolean;
  total: number; sent: number; failed: number; detail?: string; done: boolean; /** Who got it, so nobody is wished twice for the same day. */ keys?: string[];
};
type Auto = { on: string[]; sent: Record<string, string> };

const record = <T extends object>(key: string, empty: T): T => {
  const v = getState(key)?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? { ...empty, ...(v as T) } : empty;
};
export const autoSettings = () => record<Auto>(AUTO, { on: [], sent: {} });
const stopped = () => record<Record<string, string>>(STOPPED, {});

/** Everyone whose number the business has, newest first. */
export function customers(): Customer[] {
  const stop = stopped();
  const map = new Map<string, Customer>();
  type Row = { saleType?: string; redeemerPhone?: string | null; packageName?: string; usedAtMs?: number; activatedAtMs?: number; generatedAtMs?: number };
  for (const v of [...list<Row>("vouchers"), ...list<Row>("salesHistory")]) {
    const phone = businessPhone(v)?.trim();
    if (!phone || phone.replace(/\D/g, "").length < 9) continue;
    const key = phoneKey(phone);
    const lastAtMs = v.activatedAtMs ?? v.usedAtMs ?? v.generatedAtMs ?? 0;
    const known = map.get(key);
    if (known && known.lastAtMs >= lastAtMs) continue;
    map.set(key, { key, phone, packageName: String(v.packageName ?? ""), lastAtMs, stopped: !!stop[key] });
  }
  return [...map.values()].sort((a, b) => b.lastAtMs - a.lastAtMs);
}

/** People who bought online here, without those the business knows already. Offers: only who ticked them. */
export function onlineBuyers(known = customers(), offers = true): { key: string; phone: string }[] {
  if (holidaySettings().smsOnline === false) return [];
  const have = new Set(known.map((c) => c.key));
  return customerContacts().flatMap((c) => ((c.optIn || !offers) && !have.has(phoneKey(c.phone)) ? [{ key: phoneKey(c.phone), phone: c.phone }] : []));
}

const running = new Set<string>();
export const sends = (): Send[] => {
  const busy = running.has(currentTenantId() ?? "");
  // One cut short by a restart is not still going.
  return list<Send>(SENDS).map((s, i) => (s.done || (busy && i === 0) ? s : { ...s, done: true, detail: "Stopped half-way." }));
};
const update = (id: string, patch: Partial<Send>) => setState(SENDS, list<Send>(SENDS).map((s) => (s.id === id ? { ...s, ...patch } : s)), "server");

const businessName = () => String((getState("branding")?.value as { businessName?: string } | undefined)?.businessName || getTenant(currentTenantId() ?? "")?.name || "");
export const fill = (text: string) => text.replaceAll("{business}", businessName());

type Recipient = { key: string; phone: string; hidden?: boolean };

/** Starts sending; the answer comes at once and the list of sends shows how far it is. */
export function startSend(to: Recipient[], text: string, about: Pick<Send, "kind" | "holiday" | "auto">): { error: string } | { send: Send; finished: Promise<void> } {
  const tenant = currentTenantId() ?? "";
  if (running.has(tenant)) return { error: "The last message is still being sent. Wait until it is done." };
  const stop = stopped();
  const people = [...new Map(to.filter((p) => !stop[p.key]).map((p) => [p.key, p])).values()];
  if (!people.length) return { error: "Choose who should get it." };
  if (people.length > MAX_RECIPIENTS) return { error: `Send to at most ${MAX_RECIPIENTS} people at a time.` };
  const words = fill(text);
  const send: Send = { id: crypto.randomUUID(), at: new Date().toISOString(), ...about, text: words, total: people.length, sent: 0, failed: 0, done: false, keys: people.map((p) => p.key) };
  // Who got the older ones is no longer needed.
  setState(SENDS, [send, ...sends().slice(0, 29).map((s, i) => (i < 9 ? s : { ...s, keys: undefined }))], "server");
  running.add(tenant);

  const finished = (async () => {
    let sent = 0, failed = 0, inRow = 0, detail = "";
    const waiting = [...people];
    const next = async () => {
      for (let p = waiting.shift(); p; p = waiting.shift()) {
        const r = await sendSms(p.phone, words, p.hidden ? { shownTo: "Online buyer" } : {});
        if (r.ok) { sent += 1; inRow = 0; }
        else {
          failed += 1; inRow += 1; detail = r.detail;
          // The SMS balance is finished or the key is wrong: no use trying everyone.
          if (inRow >= 10) { failed += waiting.length; waiting.length = 0; }
        }
        if ((sent + failed) % 25 === 0) update(send.id, { sent, failed });
      }
    };
    try {
      await Promise.all([next(), next(), next(), next()]);
    } finally {
      running.delete(tenant);
      update(send.id, { sent, failed, done: true, ...(failed ? { detail: detail.slice(0, 200) } : {}) });
      logActivity(`${about.kind === "promo" ? "Offer" : "Greeting"} sent by SMS to ${sent} of ${send.total} customer${send.total === 1 ? "" : "s"}.`, "User", null, Date.now());
    }
  })();
  finished.catch((e) => console.warn("[greetings]", e instanceof Error ? e.message : e));
  return { send, finished };
}

export function setStopped(key: string, on: boolean) {
  const next = { ...stopped() };
  if (on) next[key] = new Date().toISOString();
  else delete next[key];
  setState(STOPPED, next, "server");
}
export function setAuto(id: string, on: boolean) {
  const a = autoSettings();
  setState(AUTO, { ...a, on: on ? [...new Set([...a.on, id])] : a.on.filter((x) => x !== id) }, "server");
}

/** Every minute for each business: on a day the owner switched on, everyone is wished once, between 8:00 and 20:00. */
export function sendHolidayTexts(now = Date.now()): Promise<void> | undefined {
  if (!(getState(AUTO)?.value as Auto | undefined)?.on?.length || !greetingsAllowed()) return;
  if (!wishesOn()) return;
  const a = autoSettings();
  const { country, timezone } = region();
  const minute = localMinutes(now, timezone);
  if (minute < 8 * 60 || minute >= 20 * 60 || running.has(currentTenantId() ?? "")) return;
  const today = localDay(now, timezone);
  const h = comingHolidays(country, today, 0).find((x) => x.date === today && a.on.includes(x.id) && !a.sent[`${x.id}-${today.slice(0, 4)}`]);
  if (!h) return;
  const holiday = `${h.id}-${today.slice(0, 4)}`;
  // Written down first: a restart half-way must not text everyone again.
  setState(AUTO, { ...a, sent: Object.fromEntries([...Object.entries(a.sent).slice(-50), [holiday, new Date(now).toISOString()]]) }, "server");
  if (!smsReady()) {
    logActivity(`${h.name}: your customers were not texted, because no SMS account is connected.`, "User", null, now);
    return;
  }
  const wished = new Set(sends().filter((s) => s.holiday === holiday).flatMap((s) => s.keys ?? []));
  const own = customers();
  const to: Recipient[] = [...own, ...onlineBuyers(own, false).map((p) => ({ ...p, hidden: true }))].filter((p) => !wished.has(p.key)).slice(0, MAX_RECIPIENTS);
  const started = startSend(to, h.sms, { kind: "greeting", holiday, auto: true });
  return "finished" in started ? started.finished : undefined;
}
