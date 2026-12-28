// Every router reports every few seconds. Most of it is only its processor, memory and clock: an open dashboard may
// show that a little later. Without this each report of each router would send every open dashboard the whole list again.

type Row = Record<string, unknown>;

/** Written by the server for itself: no screen shows them. */
const OWN_NOTES = new Set(["routerUserSync", "pppoeSync", "routerResync", "routerAlertState", "portalPush", "loginTickets"]);
/** Fields that change by themselves at every report. Anything else that changes is news. */
const TICKS: Record<string, Set<string>> = {
  routers: new Set(["cpu", "memory", "uptime", "seenHours", "lastBeatMs", "outageLogSinceMs", "uptime7Day", "uptime30Day", "lastSeen", "lastConnectedAt", "checkedAt", "lastSeenAt", "lastSeenMs", "seenAt", "seenAtMs", "neighbors"]),
  activeUsers: new Set(["lastSeenMs", "timeLeft", "timeSpent"]),
};

/** Whether the screens may hear of this save a little later. */
export function smallChange(key: string, by: string, value: unknown, old: unknown): boolean {
  if (OWN_NOTES.has(key)) return true;
  const ticks = TICKS[key];
  if (!ticks || by !== (key === "routers" ? "router" : "server") || !Array.isArray(value) || !Array.isArray(old) || value.length !== old.length) return false;
  const text = (row: unknown) => JSON.stringify(row, (name, v) => (ticks.has(name) ? undefined : v));
  return (value as Row[]).every((row, i) => row === old[i] || text(row) === text(old[i]));
}

/** Per business: the stretch of change-numbers, up to the last one, that were all small. */
const runs = new Map<string, { from: number; to: number }>();
export function noteSmall(tenantId: string, seq: number) {
  const run = runs.get(tenantId);
  if (run && run.to === seq - 1) run.to = seq;
  else runs.set(tenantId, { from: seq - 1, to: seq });
}
/** Nothing but small changes after change-number `since`? */
export function onlySmallSince(tenantId: string, since: number, seq: number) {
  const run = runs.get(tenantId);
  return !!run && run.to === seq && run.from <= since;
}
