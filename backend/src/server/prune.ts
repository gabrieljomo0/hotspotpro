// Package / voucher pruning: a second check behind the router's own limits. When a voucher whose
// package (or the voucher itself) has pruning on has used up its days or its data, or its prune
// period since the first login has passed, it is cleared at once: anyone online on it is signed out,
// its hotspot user and cookie leave the router, its Active Users row goes, and the voucher moves to
// the Trash (restorable for 7 days, like any deleted voucher).

import { findPackageByName, list, packageSeconds, voucherBytes, type Pkg, type Vch } from "./packages";
import { currentTenantId, getState, queueJob, setState } from "./store";

const DAY_MS = 24 * 60 * 60 * 1000;
const EVERY_MS = 15_000;
const lastRun = new Map<string, number>();

type Row = Record<string, unknown>;

/** Default prune period: the package's own length in days (at least 1). */
export function defaultPruneDays(pkg: Pkg | null): number {
  if (!pkg) return 1;
  return Math.max(1, Math.ceil(packageSeconds(pkg) / 86400));
}

export function pruneSettings(voucher: Vch, pkg: Pkg | null): { on: boolean; days: number } {
  const v = voucher as Vch & { pruneEnabled?: boolean; pruneAfterDays?: number };
  const p = (pkg ?? {}) as { pruneEnabled?: boolean; pruneAfterDays?: number };
  const on = typeof v.pruneEnabled === "boolean" ? v.pruneEnabled : p.pruneEnabled === true;
  const days = Number(v.pruneAfterDays ?? p.pruneAfterDays) || defaultPruneDays(pkg);
  return { on, days: Math.max(1, Math.floor(days)) };
}

/** Why a voucher with pruning on is used up, or null while it still has time and data. */
export function usedUpReason(voucher: Vch, pkg: Pkg | null, now: number): string | null {
  if (!voucher.activatedAtMs) return null; // never logged in: nothing to prune
  const { days } = pruneSettings(voucher, pkg);
  if (voucher.status === "Expired") return "used up";
  if (voucher.expiresAtMs && voucher.expiresAtMs <= now) return "time used up";
  const cap = pkg ? voucherBytes(voucher, pkg) : null;
  if (cap !== null && (voucher.bytesUsed ?? 0) >= cap) return "data used up";
  if (now >= voucher.activatedAtMs + days * DAY_MS + Math.max(0, Number(voucher.extraSeconds) || 0) * 1000) return `prune period of ${days} day${days === 1 ? "" : "s"} passed`;
  return null;
}

const quote = (s: string) => `"${s.replace(/[\\"$]/g, "")}"`;

function kickScript(code: string) {
  const u = quote(code);
  return [
    `# hotspotpro-action:prune-user`,
    `:do { /ip hotspot active remove [find where user=${u}] } on-error={ }`,
    `:do { /ip hotspot cookie remove [find where user=${u}] } on-error={ }`,
    `:do { /ip hotspot user remove [find where name=${u} comment="HotspotPro"] } on-error={ }`,
    `:put "HotspotPro: pruned voucher ${code.replace(/[^A-Za-z0-9_-]/g, "")}"`,
  ].join("\n") + "\n";
}

/** Run the prune check for the current business (at most every 15s). Returns the codes cleared. */
export function pruneUsedUpVouchers(now = Date.now(), reporting?: { token: string; users: string[] }): string[] {
  const tenant = currentTenantId() ?? "default";
  if (now - (lastRun.get(tenant) ?? 0) < EVERY_MS) return [];
  lastRun.set(tenant, now);

  const vouchers = list<Vch>("vouchers");
  const pruned: { voucher: Vch; reason: string }[] = [];
  for (const v of vouchers) {
    if (!v?.code) continue;
    const pkg = findPackageByName(v.packageName);
    if (!pruneSettings(v, pkg).on) continue;
    const reason = usedUpReason(v, pkg, now);
    if (reason) pruned.push({ voucher: v, reason });
  }
  if (pruned.length === 0) return [];

  const gone = new Set(pruned.map((p) => p.voucher.code.toLowerCase()));
  // Trash first, then the live list, so a voucher is never lost in between.
  const trash = Array.isArray(getState("voucherTrash")?.value) ? (getState("voucherTrash")!.value as Row[]) : [];
  const entry = {
    id: `vt-${now}-prune`,
    kind: "vouchers",
    label: pruned.length === 1 ? `voucher ${pruned[0].voucher.code} (pruned: ${pruned[0].reason})` : `${pruned.length} used-up vouchers (pruned)`,
    trashedAtMs: now,
    vouchers: pruned.map((p) => ({ ...p.voucher, status: "Expired" })),
  };
  setState("voucherTrash", [entry, ...trash], "server");
  setState("vouchers", vouchers.filter((v) => !gone.has(String(v?.code).toLowerCase())), "server");

  const active = list<Row>("activeUsers");
  const keptActive = active.filter((r) => !gone.has(String(r?.voucherUsername ?? "").toLowerCase()));
  if (keptActive.length !== active.length) setState("activeUsers", keptActive, "server");

  // One job per router signs out whoever is online there on a pruned voucher. Users who are not online
  // need no job: the next check-in's sweep removes hotspot users whose voucher is no longer valid.
  const routers = list<Row>("routers").filter((r) => typeof r?.provisioningToken === "string" && r.provisioningToken);
  for (const r of routers) {
    // The router checking in right now reports its own fresh list.
    const names = reporting && r.provisioningToken === reporting.token ? reporting.users : Array.isArray(r.liveUsers) ? (r.liveUsers as string[]) : [];
    const live = new Set(names.map((u) => u.toLowerCase()));
    const codes = pruned.map((p) => p.voucher.code).filter((c) => live.has(c.toLowerCase()));
    if (codes.length === 0) continue;
    queueJob(String(r.provisioningToken), codes.map(kickScript).join(""), "server:prune");
  }
  return pruned.map((p) => p.voucher.code);
}
