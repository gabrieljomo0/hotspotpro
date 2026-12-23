import { NextResponse } from "next/server";
import { sessionFromRequest, type Session } from "@/server/auth";
import { loyaltyFor, loyaltyKey, loyaltyRows } from "@/server/loyalty";
import { addVoucher, findPackageByName, findVoucher, list, packageBytes, packageSeconds, uniqueCode, updateVoucher, voucherBytes, voucherLimitBy, voucherSeconds, voucherUsesCalendar, type Pkg, type Vch } from "@/server/packages";
import { usedBytes } from "@/server/radius";
import { agentScope, filterByScope, staffMaySeeVoucher, staffOf, staffPerms } from "@/server/staff";
import { setState } from "@/server/store";

// What the owner (or an agent / system user who may) does for one customer. The voucher itself is changed
// here, so the login page, cloud login and the router all follow it.
//   POST { code, action: "extend", minutes } | { code, action: "topup", gb }
//        { code, action: "pause" | "resume" | "block" | "unblock" | "end" | "redeem" }
//        { code, action: "package", packageName }  (time and data follow the new package; the past sale stays)
//        ("end" stops the voucher for good: what Delete user does)
const NEEDS: Record<string, string[]> = {
  extend: ["users.edit"], package: ["users.edit"], topup: ["users.edit"], redeem: ["users.edit"],
  pause: ["users.terminateOwn", "users.terminateOther"], resume: ["users.terminateOwn", "users.terminateOther"],
  end: ["users.block"], block: ["users.block"], unblock: ["users.block"],
};
const no = (message: string, status: number) => NextResponse.json({ message }, { status });

function mayDo(session: Session, voucher: Vch, action: string): boolean {
  const row = voucher as unknown as Record<string, unknown>;
  if (session.st) {
    const staff = staffOf(session);
    return !!staff && staffPerms(staff).customers && staffMaySeeVoucher(staff, row);
  }
  if (session.role === "admin") return true;
  if (session.role !== "agent") return false;
  const me = list<{ id: string; isDefault?: boolean; status?: string; permissions?: Record<string, string> }>("agents").find((a) => a.id === session.sub);
  const scope = agentScope(session);
  if (!me || !scope || me.status !== "Active") return false;
  if (!me.isDefault && !NEEDS[action].some((p) => me.permissions?.[p] === "Allowed")) return false;
  return (filterByScope(scope, "vouchers", [row]) as unknown[]).length === 1;
}

/** The customer's row shows the new end time and data at once, not at the next check-in. */
function refreshRow(code: string) {
  const v = findVoucher(code);
  const pkg = v ? findPackageByName(v.packageName) : null;
  if (!v) return;
  const name = v.code.toLowerCase();
  const rows = list<Record<string, unknown>>("activeUsers");
  if (!rows.some((r) => String(r?.voucherUsername ?? "").toLowerCase() === name)) return;
  const cap = pkg && voucherLimitBy(v) !== "days" ? voucherBytes(v, pkg) : null;
  const left = cap === null ? 0 : Math.max(0, cap - Math.max(usedBytes(v.code), v.bytesUsed ?? 0));
  const next = rows.map((r) => String(r?.voucherUsername ?? "").toLowerCase() !== name ? r : {
    ...r,
    package: v.packageName,
    ...(v.expiresAtMs ? { expiresAt: new Date(v.expiresAtMs).toISOString().slice(0, 16).replace("T", " "), timeLeft: timeText(v.expiresAtMs - Date.now()) } : {}),
    ...(cap === null ? {} : { dataLeft: left >= 1024 ** 3 ? `${(left / 1024 ** 3).toFixed(2)} GB` : `${Math.round(left / 1024 ** 2)} MB` }),
    ...(v.hold ? { status: "Offline" } : {}),
  });
  setState("activeUsers", next, "server");
}
const timeText = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return no("Not signed in.", 401);
  if (session.ro) return no("You are only viewing this business.", 403);
  const body = (await request.json().catch(() => ({}))) as { code?: unknown; action?: unknown; minutes?: unknown; gb?: unknown; packageName?: unknown };
  const action = String(body.action ?? "");
  if (!Object.hasOwn(NEEDS, action)) return no("Unknown action.", 400);
  const v = findVoucher(String(body.code ?? ""));
  if (!v) return no("This customer's voucher is no longer in the list.", 404);
  if (!mayDo(session, v, action)) return no("You are not allowed to do this. Ask the business owner.", 403);
  const now = Date.now();
  const pkg = findPackageByName(v.packageName);

  if (action === "extend") {
    const minutes = Number(body.minutes);
    if (!(minutes > 0) || minutes > 366 * 1440) return no("Choose how much time to add.", 400);
    if (voucherLimitBy(v) === "data") return no("This voucher has no time limit, only data. Top up its data instead.", 400);
    const add = Math.round(minutes * 60);
    const ended = v.status === "Expired" || (!!v.expiresAtMs && v.expiresAtMs <= now);
    const cap = pkg && voucherLimitBy(v) === "both" ? packageBytes(pkg) : null;
    if (ended && cap !== null && (v.bytesUsed ?? 0) >= cap + (v.extraBytes ?? 0)) return no("This customer's data is finished. Top up data first.", 400);
    updateVoucher(v.code, {
      extraSeconds: (v.extraSeconds ?? 0) + add,
      // The clock already runs: it ends later. One that ran out starts again from now.
      ...(voucherUsesCalendar(v) && v.activatedAtMs ? { expiresAtMs: Math.max(now, v.expiresAtMs ?? now) + add * 1000 } : {}),
      ...(v.status === "Expired" && v.activatedAtMs ? { status: "Used" as const } : {}),
    });
  } else if (action === "topup") {
    const gb = Number(body.gb);
    if (!(gb > 0) || gb > 10_000) return no("Choose how much data to add.", 400);
    if (!pkg || packageBytes(pkg) === null || voucherLimitBy(v) === "days") return no("This package already has unlimited data.", 400);
    const timeLeft = !v.expiresAtMs || v.expiresAtMs > now;
    updateVoucher(v.code, {
      extraBytes: (v.extraBytes ?? 0) + Math.round(gb * 1024 ** 3),
      ...(v.status === "Expired" && v.activatedAtMs && timeLeft ? { status: "Used" as const } : {}),
    });
  } else if (action === "package") {
    const to = list<Pkg & { pendingApproval?: boolean }>("packages").find((p) => p?.name === String(body.packageName ?? "") && (p.status === "Active" || p.status === "Hidden") && p.pendingApproval !== true);
    if (!to) return no("That package is not available.", 400);
    if (to.name === v.packageName) return no("The customer already has this package.", 400);
    // The new package's own rules count from here on, not the ones set when the voucher was made.
    const next = { ...v, packageName: to.name, devices: undefined, pruneEnabled: undefined, pruneAfterDays: undefined, limitBy: undefined, countFrom: undefined };
    const calendar = voucherUsesCalendar(next);
    // Same start; the end moves by the difference between the two packages, so time added earlier is kept.
    const expiresAtMs = !v.activatedAtMs || !calendar ? undefined
      : pkg && v.expiresAtMs && voucherUsesCalendar(v) ? v.expiresAtMs + (packageSeconds(to) - packageSeconds(pkg)) * 1000
      : v.activatedAtMs + voucherSeconds(next, to) * 1000;
    if (expiresAtMs && expiresAtMs <= now) return no("This customer has already used more time than that package gives.", 400);
    if (!calendar && voucherLimitBy(next) !== "data" && (v.secondsUsed ?? 0) >= voucherSeconds(next, to)) return no("This customer has already used more time than that package gives.", 400);
    const cap = voucherLimitBy(next) === "days" ? null : voucherBytes(next, to);
    if (cap !== null && Math.max(usedBytes(v.code), v.bytesUsed ?? 0) >= cap) return no("This customer has already used more data than that package gives.", 400);
    updateVoucher(v.code, { packageName: next.packageName, devices: undefined, pruneEnabled: undefined, pruneAfterDays: undefined, limitBy: undefined, countFrom: undefined, expiresAtMs, ...(v.status === "Expired" && v.activatedAtMs ? { status: "Used" as const } : {}) });
  } else if (action === "pause" || action === "block") {
    updateVoucher(v.code, { hold: action === "pause" ? "paused" : "blocked" });
  } else if (action === "end") {
    updateVoucher(v.code, { status: "Expired", hold: undefined, ...(v.activatedAtMs ? { expiresAtMs: Math.min(now, v.expiresAtMs ?? now) } : {}) });
    const name = v.code.toLowerCase();
    setState("activeUsers", list<{ voucherUsername?: string }>("activeUsers").filter((r) => String(r?.voucherUsername ?? "").toLowerCase() !== name), "server");
  } else if (action === "resume" || action === "unblock") {
    updateVoucher(v.code, { hold: undefined });
  } else {
    const active = list<{ voucherUsername?: string; macAddress?: string; routerIp?: string }>("activeUsers").find((r) => String(r?.voucherUsername ?? "").toLowerCase() === v.code.toLowerCase());
    const rules = loyaltyFor(active?.routerIp ?? v.firstRouterIp);
    if (!rules.enabled) return no("Turn the loyalty programme on first.", 400);
    const reward = list<{ name: string }>("packages").find((p) => p.name === rules.rewardPackageName);
    if (!reward) return no("Choose the reward package in the loyalty settings first.", 400);
    const key = loyaltyKey(v.code, active?.macAddress);
    const rows = loyaltyRows();
    const points = rows[key]?.points ?? 0;
    if (!(rules.pointsToVoucherThreshold > 0) || points < rules.pointsToVoucherThreshold) return no("Not enough points yet.", 400);
    setState("loyaltyPoints", { ...rows, [key]: { points: points - rules.pointsToVoucherThreshold, at: now } }, "server");
    const code = uniqueCode();
    addVoucher({
      code, password: null, packageName: reward.name, status: "Available", delivery: "Printed", saleType: "Giveaway",
      usedByCustomerId: null, redeemerPhone: null, agentId: v.agentId, batchId: null, serverIssuedMs: now,
      generatedAt: new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), generatedAtMs: now,
    });
    return NextResponse.json({ ok: true, rewardCode: code, packageName: reward.name });
  }
  if (action !== "end") refreshRow(v.code);
  return NextResponse.json({ ok: true, voucher: findVoucher(v.code) });
}
