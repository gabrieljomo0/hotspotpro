// Router offline / back-online alerts, and a daily tidy-up of records left by routers that no longer exist.
//
// Every minute, for each business: a router whose check-in has been silent for OFFLINE_AFTER_MS is
// reported once by SMS (Settings → SMS) and email, to the router's own notification contacts or, if it
// has none, the business's "MikroTik status" contacts or else the owner's own phone, plus (if chosen) the agents who work on that router;
// when it checks in again, a "back online" follows.
// The first look at a router only records its state, so an old outage never sends a late alert.

import { syncRouterPresenceFromBeats } from "./control";
import { sendMail } from "./mail";
import { sendSms } from "./sms";
import { alertWord, checkSubscriptionTexts, ownerPhone, said, tellOwner, textOwner, wanted } from "./ownerTexts";
import { platformTenant } from "./sms";
import { addAudit, beatOf, currentTenantId, forEachTenant, getState, listTenants, pruneOrphanRouterRecords, setState, withTenant } from "./store";
import { logActivity } from "./packages";
import { runAgentSummaries } from "./agentSummary";
import { checkPendingPayouts } from "./payouts";
import { recoverPayments } from "./purchase";
import { type DeviceChange, deviceChanges, mapFeatureOn } from "./networkMap";
import type { DeviceKind } from "./networkMapTree";
import { queuePlatformChange, sendPlatformAlerts } from "./superAlerts";
import { checkStock } from "./bellAlerts";
import { runDueCleanups } from "./cleanup";
import { sendHolidayTexts } from "./greetings";
import { checkRunningOut } from "./runningOut";
import { checkUnusedVouchers } from "./unusedVouchers";

export const OFFLINE_AFTER_MS = 5 * 60 * 1000;

type Row = { ip?: string; name?: string; provisioningToken?: string; notificationPhones?: string[]; notificationEmails?: string[] };
type Notify = { mikrotikStatusEnabled?: boolean; mikrotikNotificationPhones?: string; mikrotikNotificationEmails?: string; mikrotikNotifyAgents?: boolean };
type AgentRow = { id?: string; name?: string; status?: string; isDefault?: boolean; phone?: string | null; routerIp?: string | null; routerIps?: string[] | null; settings?: { notifyPhoneOverride?: string; summarySms?: string } };

/** Phones of the active agents who work on this router, when the owner chose to text them too (Settings → SMS). */
function agentPhonesFor(row: Row): string[] {
  const account = (getState("notificationSettings")?.value ?? {}) as Notify;
  if (account.mikrotikStatusEnabled === false || account.mikrotikNotifyAgents !== true || !row.ip) return [];
  const agents = getState("agents")?.value;
  if (!Array.isArray(agents)) return [];
  return (agents as AgentRow[])
    .filter((a) => a && !a.isDefault && a.status === "Active" && (a.routerIp === row.ip || (a.routerIps ?? []).includes(row.ip!)))
    .map((a) => String(a.settings?.notifyPhoneOverride || a.settings?.summarySms || a.phone || "").trim())
    .filter((p) => p.replace(/[^0-9]/g, "").length >= 9);
}

const split = (text: string | undefined) => (text ?? "").split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);

/** `always`: for something with a switch of its own (access points), also when texts about routers are off. */
function contactsFor(row: Row, always = false): { phones: string[]; emails: string[] } | null {
  const own = { phones: (row.notificationPhones ?? []).filter(Boolean), emails: (row.notificationEmails ?? []).filter(Boolean) };
  if (own.phones.length || own.emails.length) return own;
  const account = (getState("notificationSettings")?.value ?? {}) as Notify;
  if (account.mikrotikStatusEnabled === false && !always) return null;
  const phones = split(account.mikrotikNotificationPhones);
  const emails = split(account.mikrotikNotificationEmails).filter((e) => e.includes("@"));
  // Nobody chosen: the owner. (The super admin already gets the platform's own message about every router.)
  if (!phones.length && !emails.length && currentTenantId() !== platformTenant()) phones.push(...[ownerPhone()].filter(Boolean));
  return phones.length || emails.length ? { phones, emails } : null;
}

async function notify(row: Row, offline: boolean, since: string) {
  const who = contactsFor(row);
  const name = said((row.name ?? row.ip ?? "A router").split(" (")[0]) || "A router";
  const when = new Date(since).toISOString().slice(11, 16);
  const text = offline
    ? alertWord("router", { name, time: when })
    : `HotspotPro: ${name} is back ONLINE.`;
  addAudit({ type: offline ? "router-offline" : "router-online", text: `${name} ${offline ? "went offline" : "is back online"}`, actor: "system" });
  const agentPhones = agentPhonesFor(row);
  const phones = [...new Set((who?.phones ?? []).slice(0, 5))];
  if (phones.length) await textOwner("routers", text, phones);
  for (const phone of new Set(agentPhones.slice(0, 10))) if (!phones.includes(phone)) await sendSms(phone, text);
  for (const email of (who?.emails ?? []).slice(0, 5)) await sendMail(email, offline ? `${name} is offline` : `${name} is back online`, text);
}

const KIND_NAME: Record<DeviceKind, string> = { ap: "access point", link: "point-to-point link", switch: "switch", router: "router", other: "device" };

/** An access point, link or switch went off or came back (network map). Access points are told about unless that is switched off; the others only where the owner switched it on for the device. */
async function notifyDevice(c: DeviceChange) {
  const at = (c.router.name ?? c.router.ip ?? "the router").split(" (")[0];
  const what = `${KIND_NAME[c.kind]} ${c.name}`;
  logActivity(`${what[0].toUpperCase()}${what.slice(1)} on ${at}${c.port ? ` (${c.port})` : ""} ${c.off ? "went off" : "is back on"}.`, "Router", c.router.ip);
  const ap = c.kind === "ap";
  const who = c.alert && (!ap || wanted("aps")) ? contactsFor(c.router as Row, ap) : null;
  if (!who) return;
  const text = c.off && ap ? alertWord("ap", { name: said(c.name) || "without a name", router: `${said(at)}${c.port ? ` (${said(c.port)})` : ""}` }) : c.off
    ? `HotspotPro: ${what} on ${at}${c.port ? `, port ${c.port},` : ""} is OFF. Check its power and cable.`
    : `HotspotPro: ${what} on ${at} is back ON.`;
  if (who.phones.length) await textOwner(ap ? "aps" : "routers", text, who.phones.slice(0, 5));
  for (const email of who.emails.slice(0, 5)) await sendMail(email, c.off ? `${c.name} is off` : `${c.name} is back on`, text);
}

/** One pass over every business's routers. */
export async function checkRouterAlerts(now = Date.now()) {
  const pending: (() => Promise<void>)[] = [];
  forEachTenant((tenant) => {
    // Agents and lists read the saved status; without this it stayed "Online" until the owner opened a page.
    syncRouterPresenceFromBeats(true);
    const routers = getState("routers")?.value;
    if (!Array.isArray(routers)) return;
    const state = { ...((getState("routerAlertState")?.value ?? {}) as Record<string, "online" | "offline">) };
    let changed = false;
    for (const row of routers as Row[]) {
      const token = row?.provisioningToken;
      if (!token || (row as { vendor?: string }).vendor === "Cloud") continue; // cloud gateways have no check-in to watch
      const beat = beatOf(token);
      if (!beat) continue; // never checked in yet: nothing to report
      const nowState = now - Date.parse(beat) > OFFLINE_AFTER_MS ? "offline" : "online";
      const was = state[token];
      if (was === nowState) continue;
      state[token] = nowState;
      changed = true;
      // First look only records the state, so an outage from before this started is not reported late.
      if (!was) {
        if (nowState === "online") tellOwner("routerAdded", `HotspotPro: the router ${said((row.name ?? row.ip ?? "").split(" (")[0])} is connected.`);
        continue;
      }
      const tenantId = tenant.id;
      queuePlatformChange({ key: `${tenantId}|${token}`, business: tenant.name, what: `router ${(row.name ?? row.ip ?? "").split(" (")[0]}`, off: nowState === "offline" });
      pending.push(() => import("./store").then(({ withTenant }) => withTenant(tenantId, () => notify(row, nowState === "offline", beat))));
    }
    if (changed) setState("routerAlertState", state, "server");
    if (mapFeatureOn()) for (const c of deviceChanges(now)) {
      queuePlatformChange({ key: `${tenant.id}|${c.router.ip}|${c.mac}`, business: tenant.name, what: `${KIND_NAME[c.kind]} ${c.name} on ${(c.router.name ?? c.router.ip ?? "").split(" (")[0]}${c.port ? ` (${c.port})` : ""}`, off: c.off });
      pending.push(() => withTenant(tenant.id, () => notifyDevice(c)));
    }
  });
  for (const run of pending) {
    try {
      await run();
    } catch (error) {
      console.warn("[alerts] could not send:", error instanceof Error ? error.message : error);
    }
  }
  await sendPlatformAlerts(now);
}

let started = false;
export function startRouterAlerts() {
  if (started) return;
  started = true;
  const tick = () => void checkRouterAlerts().catch(() => undefined);
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 60_000).unref();
  // Daily: forget check-ins, outages, logs and commands of routers that no longer exist.
  const tidy = () => {
    try {
      const removed = forEachTenant(() => pruneOrphanRouterRecords()).reduce((a, b) => a + b, 0);
      if (removed) console.log(`[hotspotpro] removed ${removed} leftover record(s) of deleted routers`);
    } catch (error) {
      console.warn("[hotspotpro] tidy-up skipped:", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(tidy, 60_000).unref();
  // Hourly: weekly / monthly sales summaries to agents who have them switched on.
  const summaries = () => {
    for (const tenant of listTenants()) {
      void withTenant(tenant.id, () => runAgentSummaries()).catch(() => undefined);
    }
  };
  setTimeout(summaries, 6 * 60_000).unref();
  // Every 3 minutes: agent payouts still waiting for Hubtel's answer.
  const payoutsDue = () => {
    for (const tenant of listTenants()) {
      void withTenant(tenant.id, () => checkPendingPayouts()).catch(() => undefined);
    }
  };
  setInterval(payoutsDue, 3 * 60_000).unref();
  let asking = false;
  const late = async () => {
    if (asking) return;
    asking = true;
    for (const tenant of listTenants()) await withTenant(tenant.id, () => recoverPayments()).catch(() => undefined);
    asking = false;
  };
  setInterval(() => void late(), 60_000).unref();
  // Every minute: clean-ups that are due, and stock running low.
  let keeping = false;
  const upkeep = async () => {
    if (keeping) return;
    keeping = true;
    let n = 0;
    for (const tenant of listTenants()) {
      for (const job of [runDueCleanups, checkStock, checkUnusedVouchers, sendHolidayTexts, checkSubscriptionTexts]) {
        try {
          withTenant(tenant.id, () => job());
        } catch (error) {
          console.warn("[upkeep]", error instanceof Error ? error.message : error);
        }
      }
      // With thousands of businesses: let requests through in between.
      if ((n += 1) % 10 === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    keeping = false;
  };
  setInterval(() => void upkeep(), 60_000).unref();
  // Every minute: customers whose time or data is about to finish. One business waiting for a payment company does not hold up the others.
  setInterval(() => { for (const tenant of listTenants()) void withTenant(tenant.id, () => checkRunningOut()).catch((error) => console.warn("[running out]", error instanceof Error ? error.message : error)); }, 60_000).unref();
  setInterval(summaries, 3600 * 1000).unref();
  setInterval(tidy, 24 * 3600 * 1000).unref();
}
