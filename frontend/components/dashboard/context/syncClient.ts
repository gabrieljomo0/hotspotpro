"use client";

// Talks to the HotspotPro server (/api/state) so every slice of saved data
// lives on the server instead of only in one browser.
//
//  - On load, ONE request fetches every saved slice (bootstrap()).
//  - Changes are sent to the server a moment after they happen (queueSave()).
//  - A light poll (every few seconds, and when the tab regains focus) pulls in
//    changes made elsewhere — another admin, an agent, or the router calling
//    back after it finished its setup script.
//
// If the server can't be reached or the visitor isn't signed in, everything
// quietly falls back to browser-only storage, exactly as before.

export type ServerDoc = { value: unknown; rev: number; seq: number; updatedAt: string };

/** While the dashboard tab is open, pull router/check-in changes quickly. */
const POLL_VISIBLE_MS = 2000;
const POLL_HIDDEN_MS = 12000;
const SAVE_DELAY_MS = 300;

import { checkCacheScope, purgeLocalCache } from "./localCache";

let online = false;
let bootPromise: Promise<void> | null = null;
let docs: Record<string, ServerDoc> = {};
let seq = 0;
/** Whose data this tab holds, as the server named it when the tab opened. */
let scope: string | undefined;
let pollTimer: ReturnType<typeof setInterval> | null = null;

const known = new Map<string, string>(); // last JSON the server is known to have, per slice
const pending = new Map<string, unknown>(); // values waiting to be saved
const timers = new Map<string, ReturnType<typeof setTimeout>>();
// When this tab last sent each slice: a poll that left before (or just around) that send carries the
// older copy and must not put it back on screen (it would then be saved again, undoing the change).
const lastSendAt = new Map<string, number>();
const SEND_GUARD_MS = 1500;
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

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 5000) {
  const controller = new AbortController();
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
      try {
        const response = await fetchJson("/api/state");
        if (response.ok) {
          const data = (await response.json()) as { seq: number; docs: Record<string, ServerDoc>; scope?: string; readOnly?: string[] };
          if (checkCacheScope(data.scope)) {
            window.location.reload();
            return new Promise<void>(() => undefined); // wait for the reload
          }
          docs = data.docs;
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

async function poll() {
  if (!online || document.visibilityState === "hidden") return;
  const startedAt = Date.now();
  try {
    const response = await fetchJson(`/api/state?since=${seq}`);
    if (response.status === 401) {
      online = false;
      stopPolling();
      return;
    }
    if (!response.ok) return;
    const data = (await response.json()) as { seq: number; docs: Record<string, ServerDoc>; scope?: string };
    // Same business and person, but cleared since (another account signing in here has its own reload).
    if (scope && data.scope && data.scope !== scope && data.scope.split("|").slice(0, 3).join("|") === scope.split("|").slice(0, 3).join("|")) {
      startOver();
      return;
    }
    seq = Math.max(seq, data.seq);
    for (const [name, doc] of Object.entries(data.docs)) {
      // This tab saved it while the poll was on its way: the poll's copy may be the older one.
      if ((lastSendAt.get(name) ?? 0) > startedAt - SEND_GUARD_MS) continue;
      docs[name] = doc;
      // Never overwrite something this tab hasn't finished saving yet.
      if (pending.has(name)) continue;
      const json = JSON.stringify(doc.value);
      if (known.get(name) === json) continue;
      known.set(name, json);
      listeners.get(name)?.forEach((cb) => cb(doc.value));
    }
  } catch {
    // Server unreachable for a moment — try again next tick.
  }
}

function restartPollTimer() {
  if (typeof window === "undefined") return;
  if (pollTimer) clearInterval(pollTimer);
  const ms = document.visibilityState === "hidden" ? POLL_HIDDEN_MS : POLL_VISIBLE_MS;
  pollTimer = setInterval(() => void poll(), ms);
}

function startPolling() {
  if (pollTimer || typeof window === "undefined") return;
  restartPollTimer();
  document.addEventListener("visibilitychange", () => {
    restartPollTimer();
    if (document.visibilityState === "visible") void poll();
  });
  window.addEventListener("pagehide", flushSaves);
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}


async function send(name: string, value: unknown, keepalive = false) {
  lastSendAt.set(name, Date.now());
  // Keep the cached copy current, so a screen that opens next starts from this value, not an older one.
  const before = docs[name];
  docs[name] = { value, rev: before?.rev ?? 0, seq: before?.seq ?? 0, updatedAt: new Date().toISOString() };
  try {
    const response = await fetchJson(
      `/api/state/${encodeURIComponent(name)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, scope }),
        keepalive,
      },
      15000,
    );
    if (response.status === 401) {
      online = false;
      stopPolling();
      return;
    }
    if (response.status === 409) {
      startOver();
      return;
    }
    if (response.status === 403) {
      refused.add(name);
      return;
    }
    if (!response.ok) return;
    const result = (await response.json()) as { seq: number };
    // The poll hands our own change back; that's fine, it matches `known`.
    void result;
  } catch {
    // Not saved this time; the next change retries, and the browser copy is intact.
    known.delete(name);
  }
}

/** Save `value` for slice `name` shortly (merges rapid changes into one request). */
export function queueSave(name: string, value: unknown) {
  if (!online || refused.has(name)) return;
  const json = JSON.stringify(value);
  if (known.get(name) === json) return;
  pending.set(name, value);
  const old = timers.get(name);
  if (old) clearTimeout(old);
  timers.set(
    name,
    setTimeout(async () => {
      timers.delete(name);
      const latest = pending.get(name);
      pending.delete(name);
      if (latest === undefined) return;
      known.set(name, JSON.stringify(latest));
      await send(name, latest);
    }, SAVE_DELAY_MS),
  );
}

export function flushSaves() {
  if (!online) return;
  for (const [name, timer] of timers) {
    clearTimeout(timer);
    const value = pending.get(name);
    pending.delete(name);
    timers.delete(name);
    if (value !== undefined) {
      known.set(name, JSON.stringify(value));
      void send(name, value, true);
    }
  }
}

/** Persist one slice immediately and wait (so routers can sync vouchers that just got created). */
export async function persistNow(name: string, value: unknown) {
  if (!online) return;
  const old = timers.get(name);
  if (old) clearTimeout(old);
  timers.delete(name);
  pending.delete(name);
  known.set(name, JSON.stringify(value));
  await send(name, value);
}

/** Admin: wipe every slice on the server (Settings → Start over). */
export async function wipeServerData() {
  try {
    await fetchJson("/api/state", { method: "DELETE" });
  } catch {
    /* offline — local wipe still happens */
  }
}
