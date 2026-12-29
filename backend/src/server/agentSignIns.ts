// What the Agents → Devices and PIN & Security pages show: when each agent last signed in, and the
// phones / computers they signed in from. Written by the server on every agent sign-in.

import { region } from "./region";
import { getState, setState } from "./store";

type Row = Record<string, unknown> & { id?: string };
type Device = { id: string; deviceName: string; browser: string; lastActive: string; status: "Active" | "Blocked" };

const MAX_DEVICES = 10;

/** "15 Dec 2026, 14:03" (the format the dashboard uses for dates). */
export function signInTime(at = Date.now()) {
  return new Date(at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: region().timezone });
}

/** A short name for the device and browser, from the browser's User-Agent. */
export function describeDevice(userAgent: string): { deviceName: string; browser: string } {
  const ua = userAgent || "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "";
  const deviceName =
    os === "Android" ? "Android phone" : os === "iOS" ? (/iPad/i.test(ua) ? "iPad" : "iPhone") : os === "Windows" ? "Windows computer" : os === "macOS" ? "Mac" : os === "Linux" ? "Linux computer" : "Unknown device";
  const name = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return { deviceName, browser: os ? `${name} on ${os}` : name };
}

/** The model a phone's browser gives ("Samsung SM-A135F", "iPhone"); "" when it gives none. Newer browsers hide it as "K". */
export function phoneModel(userAgent: string): string {
  const ua = userAgent || "";
  const model = (/Android[^;)]*;\s*(?:[a-z]{2}[-_][a-zA-Z]{2};\s*)?([^;)]+?)(?:\s+Build\/[^;)]*)?\s*[;)]/.exec(ua)?.[1] ?? "").replace(/[^\p{L}\p{N} ._+()-]/gu, "").trim().slice(0, 40);
  if (model && !/^(K|wv|Mobile|Tablet|rv.*)$/i.test(model)) return /^SM-/.test(model) ? `Samsung ${model}` : model;
  const kind = describeDevice(ua).deviceName;
  return kind === "Unknown device" ? "" : kind;
}

export const DEVICE_COOKIE = "hp_device";
export const DEVICE_BLOCKED_MESSAGE = "This device has been blocked by admin. Please contact admin.";

/** Rows from before each phone got its own id: the same browser gave the same id, so similar phones looked like one. */
export function deviceId(userAgent: string) {
  let h = 2166136261;
  for (let i = 0; i < userAgent.length; i++) h = Math.imul(h ^ userAgent.charCodeAt(i), 16777619);
  return `dev-${(h >>> 0).toString(36)}`;
}

/** Record that this agent just signed in from this browser. Call inside the business (withTenant). */
export function recordAgentSignIn(agentId: string, userAgent: string, at = Date.now(), device = deviceId(userAgent)) {
  const list = getState("agents")?.value;
  if (!Array.isArray(list)) return;
  const when = signInTime(at);
  const id = device;
  const older = deviceId(userAgent);
  const { deviceName, browser } = describeDevice(userAgent);
  let changed = false;
  const next = (list as Row[]).map((a) => {
    if (!a || a.id !== agentId) return a;
    changed = true;
    const old = (Array.isArray(a.devices) ? (a.devices as Device[]) : []).filter((d) => d && d.id !== id && !(d.id === older && d.status !== "Blocked") && !isMadeUp(d));
    const devices = [{ id, deviceName, browser, lastActive: when, status: "Active" as const }, ...old].slice(0, MAX_DEVICES);
    return { ...a, lastLogin: when, devices };
  });
  if (changed) setState("agents", next, "server:sign-in");
}

/** The owner blocked this device for this agent (Agents -> Devices). */
export function deviceBlocked(agent: { devices?: unknown } | null | undefined, device: string | undefined): boolean {
  return !!device && Array.isArray(agent?.devices) && (agent.devices as Device[]).some((d) => d?.id === device && d.status === "Blocked");
}

/** The sample device older dashboards came with. */
export const isMadeUp = (d: { id?: unknown; deviceName?: unknown } | null | undefined) => d?.id === "dev-admin-1" && d?.deviceName === "Owner's MacBook Pro";

/**
 * Someone saves the agents list: the sign-ins the server recorded win over an older copy on their
 * screen. Device status (Block, Force logout) still comes from what they saved.
 */
export function keepSignIns(incoming: Row[], stored: unknown): Row[] {
  const old = new Map((Array.isArray(stored) ? (stored as Row[]) : []).filter(Boolean).map((r) => [r.id, r]));
  return incoming.map((r) => {
    const before = r && old.get(r.id);
    if (!before) return r;
    const theirs = new Map((Array.isArray(r.devices) ? (r.devices as Device[]) : []).filter(Boolean).map((d) => [d.id, d]));
    const seen = new Set<string>();
    const devices: Device[] = [];
    for (const d of Array.isArray(before.devices) ? (before.devices as Device[]) : []) {
      if (!d || isMadeUp(d)) continue;
      seen.add(d.id);
      devices.push(theirs.has(d.id) ? { ...d, status: theirs.get(d.id)!.status } : d);
    }
    for (const d of theirs.values()) if (!seen.has(d.id) && !isMadeUp(d)) devices.push(d);
    const storedLogin = typeof before.lastLogin === "string" && before.lastLogin && before.lastLogin !== "Just now" ? before.lastLogin : null;
    return { ...r, devices, lastLogin: storedLogin ?? (r.lastLogin === "Just now" ? "Never" : r.lastLogin) };
  });
}
