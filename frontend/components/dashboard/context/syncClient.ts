"use client";

// Talks to the HotspotPro server (/api/state) so every slice of saved data
// lives on the server instead of only in one browser.
//
//  - On load, ONE request fetches every saved slice (bootstrap()).
//  - Changes are sent to the server a moment after they happen (queueSave()).
//  - One request waits at the server for news (and one goes out when the tab regains focus); it pulls in
//    changes made elsewhere — another admin, an agent, or the router calling
//    back after it finished its setup script.
//
// If the server can't be reached or the visitor isn't signed in, everything
// quietly falls back to browser-only storage, exactly as before.

export type ServerDoc = { value: unknown; rev: number; seq: number; updatedAt: string };

/** The server keeps the question open until something changed (25 s at most), so news shows at once. */
const WAIT_TIMEOUT_MS = 40_000;
const ASK_AGAIN_MS = 300;
/** Something changes all the time, or the server has too many waiting: ask at this pace. */
const BUSY_MS = 2000;
const CROWDED_MS = 5000;
const SAVE_DELAY_MS = 100;

import { onCustomerPage } from "@/lib/customerPage";
import { tidySaved } from "./tidySaved";
import { checkCacheScope, purgeLocalCache } from "./localCache";
import { makePatch } from "./statePatch";

let online = false;
let bootPromise: Promise<void> | null = null;
let docs: Record<string, ServerDoc> = {};
let seq = 0;
/** Whose data this tab holds, as the server named it when the tab opened. */
let scope: string | undefined;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let polling = false;
let waitingCall: AbortController | null = null;

const known = new Map<string, string>(); // last JSON the server is known to have, per slice
const pending = new Map<string, unknown>(); // values waiting to be saved
const timers = new Map<string, ReturnType<typeof setTimeout>>();
// Being sent now, and when the last send of each slice finished. A poll that left before that moment may
// carry the older copy and must not put it back on screen.
const sending = new Map<string, Promise<void>>();
const lastSentAt = new Map<string, number>();
const lastSentJson = new Map<string, string>();
const failures = new Map<string, number>();
const listeners = new Map<string, Set<(value: unknown) => void>>();
const readyWaiters = new Set<() => void>();
let ready = false;

export function isOnline() {
  return online;
}

export function isSyncReady() {
  return ready;
}

export function onSyncReady(cb: () => void) {
  if (ready) cb();
  else readyWaiters.add(cb);
  return () => readyWaiters.delete(cb);
}

function markReady() {
  ready = true;
  readyWaiters.forEach((cb) => cb());
  readyWaiters.clear();
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 5000, controller = new AbortController()) {
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, credentials: "same-origin" });
  } finally {
    clearTimeout(timer);
  }
}

/** Lists this signed-in person may not change (e.g. a system user and the owner's settings): not sent again. */
const refused = new Set<string>();

/** Loads every saved slice from the server once; resolves with the slices (or null when offline). */
export function bootstrap(): Promise<Record<string, ServerDoc> | null> {
  if (!bootPromise) {
    bootPromise = (async () => {
      if (onCustomerPage()) return markReady();
      try {
        const response = await fetchJson("/api/state");
        if (response.ok) {
          const data = (await response.json()) as { seq: number; docs: Record<string, ServerDoc>; scope?: string; readOnly?: string[] };
          if (checkCacheScope(data.scope)) {
            window.location.reload();
            return new Promise<void>(() => undefined); // wait for the reload
          }
          docs = data.docs;
          for (const [name, doc] of Object.entries(docs)) doc.value = tidySaved(name, doc.value);
          seq = data.seq;
          scope = data.scope;
          data.readOnly?.forEach((name) => refused.add(name));
          online = true;
          startPolling();
        }
      } catch {
        online = false;
      }
      markReady();
    })();
  }
  return bootPromise.then(() => (online ? docs : null));
}

export function serverDoc(name: string) {
  return docs[name];
}

export function remember(name: string, json: string) {
  known.set(name, json);
}

export function isKnown(name: string, json: string) {
  return known.get(name) === json;
}

export function subscribe(name: string, cb: (value: unknown) => void) {
  let set = listeners.get(name);
  if (!set) listeners.set(name, (set = new Set()));
  set.add(cb);
  return () => set!.delete(cb);
}

/** The business was cleared while this tab was open: drop the old copy (never save it back) and start again. */
function startOver() {
  online = false;
  stopPolling();
  timers.forEach((timer) => clearTimeout(timer));
  timers.clear();
  pending.clear();
  purgeLocalCache();
  window.location.reload();
}

const tabHidden = () => document.visibilityState === "hidden";

/** Returns how long to wait before asking again. */
async function poll(wait = false): Promise<number> {
  if (!online || tabHidden()) return BUSY_MS;
  const startedAt = Date.now();
  try {
    const call = new AbortController();
    if (wait) waitingCall = call;
    const response = await fetchJson(`/api/state?since=${seq}${wait ? "&wait=1" : ""}`, undefined, wait ? WAIT_TIMEOUT_MS : 5000, call);
    if (response.status === 401) {
      online = false;
      stopPolling();
      return BUSY_MS;
    }
    if (!response.ok) return CROWDED_MS;
    const data = (await response.json()) as { seq: number; docs: Record<string, ServerDoc>; scope?: string; waited?: boolean };
    // Same business and person, but cleared since (another account signing in here has its own reload).
    if (scope && data.scope && data.scope !== scope && data.scope.split("|").slice(0, 3).join("|") === scope.split("|").slice(0, 3).join("|")) {
      startOver();
      return BUSY_MS;
    }
    let skipped = false;
    for (const [name, doc] of Object.entries(data.docs)) {
      // This tab is saving it, or saved it while the poll was on its way: look again at the next poll.
      if (pending.has(name) || sending.has(name) || (lastSentAt.get(name) ?? 0) >= startedAt) {
        skipped = true;
        continue;
      }
      // A question that waited can be answered after a newer one: never go back to the older copy.
      if ((docs[name]?.seq ?? 0) > doc.seq) continue;
      doc.value = tidySaved(name, doc.value);
      docs[name] = doc;
      const json = JSON.stringify(doc.value);
      if (known.get(name) === json) continue;
      known.set(name, json);
      listeners.get(name)?.forEach((cb) => cb(doc.value));
    }
    // Move on only when nothing was passed over, so no change made elsewhere is ever missed.
    if (!skipped) seq = Math.max(seq, data.seq);
    if (data.waited === false) return CROWDED_MS;
    return Date.now() - startedAt < BUSY_MS ? BUSY_MS : ASK_AGAIN_MS;
  } catch {
    return BUSY_MS; // Server unreachable for a moment (or this tab was put away): try again.
  }
}

/** One question at a time; none while the tab is hidden. */
async function keepAsking() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  if (polling || !online || tabHidden()) return;
  polling = true;
  const pause = await poll(true);
  polling = false;
  waitingCall = null;
  if (online && !tabHidden()) pollTimer = setTimeout(() => void keepAsking(), pause);
}

let watching = false;
function startPolling() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  void keepAsking();
  document.addEventListener("visibilitychange", () => {
    if (tabHidden()) {
      waitingCall?.abort();
      return;
    }
    // A question from before the tab was put away may still be ending: this one goes out by itself.
    void poll().then(() => keepAsking());
  });
  window.addEventListener("pagehide", flushSaves);
}

function stopPolling() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  waitingCall?.abort();
}

/** Ask for changes made on the server now, not at the next tick (after an action the server carried out). */
export async function refreshNow(): Promise<void> {
  await poll();
}

/** One save. "again": it did not reach the server (try later); "done" also covers a refused save. */
async function send(name: string, json: string, baseJson: string | undefined, keepalive = false): Promise<"done" | "again"> {
  const value = JSON.parse(json) as unknown;
  // Keep the cached copy current, so a screen that opens next starts from this value, not an older one.
  const before = docs[name];
  docs[name] = { value, rev: before?.rev ?? 0, seq: before?.seq ?? 0, updatedAt: new Date().toISOString() };
  const put = (body: unknown) =>
    fetchJson(
      `/api/state/${encodeURIComponent(name)}`,
      { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive },
      15000,
    );
  try {
    // Only what this screen changed since it last matched the server.
    const patch = baseJson === undefined ? null : makePatch(JSON.parse(baseJson), value);
    let response = await put(patch ? { patch, scope } : { value, scope });
    // The server has no copy these changes fit on (nothing saved yet): send the whole list.
    if (response.status === 422 && patch) response = await put({ value, scope });
    if (response.status === 401) {
      online = false;
      stopPolling();
      return "done";
    }
    if (response.status === 409) {
      startOver();
      return "done";
    }
    if (response.status === 403) {
      refused.add(name);
      return "done";
    }
    return response.status >= 500 || response.status === 429 ? "again" : "done";
  } catch {
    return "again";
  }
}

/** Send what is waiting for this slice; saves of one slice go one after the other, never at once. */
async function drain(name: string, keepalive = false): Promise<void> {
  const busy = sending.get(name);
  if (busy) {
    await busy;
    return pending.has(name) ? drain(name, keepalive) : undefined;
  }
  const timer = timers.get(name);
  if (timer) clearTimeout(timer);
  timers.delete(name);
  if (!pending.has(name) || !online) return;
  const latest = pending.get(name);
  pending.delete(name);
  const json = JSON.stringify(latest);
  const base = known.get(name);
  if (json === undefined || base === json) return;
  known.set(name, json);
  lastSentJson.set(name, json);
  const run = (async () => {
    const result = await send(name, json, base, keepalive);
    lastSentAt.set(name, Date.now());
    if (result === "done") {
      failures.delete(name);
      return;
    }
    // Not saved: compare with the last copy the server had again, and try once more in a moment.
    if (base === undefined) known.delete(name);
    else known.set(name, base);
    lastSentJson.delete(name);
    if (!pending.has(name)) pending.set(name, latest);
    const n = (failures.get(name) ?? 0) + 1;
    failures.set(name, n);
    if (!timers.has(name)) timers.set(name, setTimeout(() => void drain(name), Math.min(30_000, 1000 * 2 ** n)));
  })();
  sending.set(name, run);
  try {
    await run;
  } finally {
    sending.delete(name);
  }
}

/** Save `value` for slice `name` shortly (merges rapid changes into one request). */
export function queueSave(name: string, value: unknown) {
  if (!online || refused.has(name)) return;
  if (known.get(name) === JSON.stringify(value) && !pending.has(name)) return;
  pending.set(name, value);
  const old = timers.get(name);
  if (old) clearTimeout(old);
  timers.set(name, setTimeout(() => void drain(name), SAVE_DELAY_MS));
}

export function flushSaves() {
  if (!online) return;
  for (const name of [...pending.keys()]) void drain(name, true);
}

/** Persist one slice immediately and wait (so routers can sync vouchers that just got created). */
export async function persistNow(name: string, value: unknown) {
  if (!online || refused.has(name)) return;
  // The same value already went out (the normal save was quicker): sending it again later could undo
  // what someone else changed in between.
  if (lastSentJson.get(name) === JSON.stringify(value)) {
    await sending.get(name);
    return;
  }
  pending.set(name, value);
  await drain(name);
}

/** Admin: wipe every slice on the server (Settings → Start over). */
export async function wipeServerData() {
  try {
    await fetchJson("/api/state", { method: "DELETE" });
  } catch {
    /* offline — local wipe still happens */
  }
}
