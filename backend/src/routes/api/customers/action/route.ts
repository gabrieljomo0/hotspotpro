import { dataText, GB } from "@/server/dataSize";
import { NextResponse } from "next/server";
import { sessionFromRequest, type Session } from "@/server/auth";
import { AGENT_NEEDS, agentMayDo } from "@/server/agentCustomer";
import { loyaltyFor, loyaltyKey, loyaltyProgress, spendReward } from "@/server/loyalty";
import { addVoucher, findPackageByName, findVoucher, list, packageBytes, packageSeconds, uniqueCode, updateVoucher, voucherBytes, voucherStopBytes, voucherLimitBy, voucherSeconds, voucherUsesCalendar, type Pkg, type Vch } from "@/server/packages";
import { letIn } from "@/server/letIn";
import { addRenewalSale } from "@/server/renewalSale";
import { usedBytes, usedSeconds } from "@/server/radius";
import { staffMaySeeVoucher, staffOf, staffPerms } from "@/server/staff";
import { setState } from "@/server/store";
import { whoDid, withChange } from "@/server/voucherHistory";
import { allowMove, stopMove, oneHolder, voucherMoveOn } from "@/server/voucherMove";

// What the owner (or an agent / system user who may) does for one customer. The voucher itself is changed
// here, so the login page, cloud login and the router all follow it.
//   POST { code, action: "extend", minutes } | { code, action: "topup", gb }
//        { code, action: "renew", count }  (one that ran out: its package's whole time and data again, from now; count: it was paid, so it is a sale)
//        { code, action: "pause" | "resume" | "block" | "unblock" | "end" | "redeem" }
//        { code, action: "move" }  (another phone may take this one-phone voucher, within a day; stop: true takes that back)
//        { code, action: "package", packageName }  (time and data follow the new package; the past sale stays)
//        ("end" stops the voucher for good: what Delete user does)
const no = (message: string, status: number) => NextResponse.json({ message }, { status });

/** After these the phone may be online (longer): the router signs it in again with the new limits. */
const LETS_IN = new Set(["extend", "renew", "topup", "package", "resume", "unblock"]);

function mayDo(session: Session, voucher: Vch, action: string): boolean {
  const row = voucher as unknown as Record<string, unknown>;
  if (session.st) {
    const staff = staffOf(session);
    return !!staff && staffPerms(staff).customers && staffMaySeeVoucher(staff, row);
  }
  if (session.role === "admin") return true;
  return agentMayDo(session, row, AGENT_NEEDS[action]);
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
    ...(cap === null ? {} : { dataLeft: dataText(left) }),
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
  const body = (await request.json().catch(() => ({}))) as { code?: unknown; action?: unknown; minutes?: unknown; gb?: unknown; packageName?: unknown; stop?: unknown; count?: unknown };
  const action = String(body.action ?? "");
  if (!Object.hasOwn(AGENT_NEEDS, action)) return no("Unknown action.", 400);
  const v = findVoucher(String(body.code ?? ""));
  if (!v) return no("This customer's voucher is no longer in the list.", 404);
  if (v.addedTo) return no(`The time and data of this voucher went to voucher ${v.addedTo}. Open that one instead.`, 400);
  if (!mayDo(session, v, action)) return no("You are not allowed to do this. Ask the business owner.", 403);
  const now = Date.now();
  const pkg = findPackageByName(v.packageName);
  const by = whoDid(session), usedNow = Math.max(usedBytes(v.code), v.bytesUsed ?? 0);
  // Time from the first sign-in moves its end; other time is counted by the seconds online.
  const clock = voucherUsesCalendar(v) && !!v.activatedAtMs;
  const spentNow = clock ? {} : { spent: usedSeconds(v) };

  if (action === "extend") {
    const minutes = Number(body.minutes);
    if (!(minutes > 0) || minutes > 366 * 1440) return no("Choose how much time to add, up to 366 days.", 400);
    if (voucherLimitBy(v) === "data") return no("This voucher has no time limit, only data. Top up its data instead.", 400);
    const add = Math.round(minutes * 60);
    const ended = v.status === "Expired" || (!!v.expiresAtMs && v.expiresAtMs <= now);
    const cap = voucherStopBytes(v, pkg);
    if (ended && cap !== null && (v.bytesUsed ?? 0) >= cap) return no("This customer's data is finished too. Use Renew, or add data first.", 400);
    // The clock already runs: it ends later. One that ran out starts again from now.
    const expiresAtMs = clock ? Math.max(now, v.expiresAtMs ?? now) + add * 1000 : undefined;
    updateVoucher(v.code, {
      extraSeconds: (v.extraSeconds ?? 0) + add,
      changes: withChange(v, { at: now, kind: "extend", seconds: add, ...(expiresAtMs ? { was: v.expiresAtMs ?? now, ends: expiresAtMs } : {}), ...spentNow, bytesUsed: usedNow, by }),
      ...(expiresAtMs ? { expiresAtMs } : {}),
      ...(v.status === "Expired" && v.activatedAtMs ? { status: "Used" as const } : {}),
    });
  } else if (action === "renew") {
    if (!pkg) return no("This voucher's package was deleted, so it cannot be renewed.", 400);
    if (!v.activatedAtMs) return no("Nobody has used this voucher yet.", 400);
    const limitBy = voucherLimitBy(v), calendar = voucherUsesCalendar(v);
    const used = Math.max(usedBytes(v.code), v.bytesUsed ?? 0), spent = usedSeconds(v);
    const cap = limitBy === "days" ? null : voucherBytes(v, pkg);
    const over = v.status === "Expired" || (calendar && !!v.expiresAtMs && v.expiresAtMs <= now) || (voucherStopBytes(v, pkg) !== null && used >= voucherStopBytes(v, pkg)!) || (!calendar && limitBy !== "data" && spent >= voucherSeconds(v, pkg));
    if (!over) return no("This voucher still has time and data. Add time or data instead.", 400);
    // What an agent renews always counts; the business itself chooses.
    const sale = addRenewalSale(v, pkg, body.count === true || session.role === "agent", now);
    const allSeconds = Math.max(v.extraSeconds ?? 0, spent) + packageSeconds(pkg);
    updateVoucher(v.code, {
      status: "Used" as const,
      changes: withChange(v, {
        at: now, kind: "renew", code: sale, bytesUsed: used, by,
        ...(calendar ? { seconds: packageSeconds(pkg), was: v.expiresAtMs ?? now, ends: now + packageSeconds(pkg) * 1000 } : limitBy === "data" ? {} : { seconds: allSeconds - spent, spent }),
        ...(cap === null ? {} : { bytes: (packageBytes(pkg) ?? 0) + Math.max(v.extraBytes ?? 0, used) - used }),
      }),
      ...(calendar ? { expiresAtMs: now + packageSeconds(pkg) * 1000, extraSeconds: (v.extraSeconds ?? 0) + packageSeconds(pkg) } : limitBy === "data" ? {} : { extraSeconds: Math.max(v.extraSeconds ?? 0, spent) }),
      ...(cap === null ? {} : { extraBytes: Math.max(v.extraBytes ?? 0, used) }),
    });
  } else if (action === "topup") {
    const gb = Number(body.gb);
    if (!(gb > 0) || gb > 10_000) return no("Choose how much data to add.", 400);
    if (!pkg || packageBytes(pkg) === null || voucherLimitBy(v) === "days") return no("This package already has unlimited data.", 400);
    const timeLeft = !v.expiresAtMs || v.expiresAtMs > now;
    updateVoucher(v.code, {
      extraBytes: (v.extraBytes ?? 0) + Math.round(gb * GB),
      changes: withChange(v, { at: now, kind: "data", bytes: Math.round(gb * GB), bytesUsed: usedNow, by }),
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
    const cap = voucherStopBytes(next, to);
    if (cap !== null && Math.max(usedBytes(v.code), v.bytesUsed ?? 0) >= cap) return no("This customer has already used more data than that package gives.", 400);
    updateVoucher(v.code, { changes: withChange(v, { at: now, kind: "package", packageName: v.packageName, by }), packageName: next.packageName, devices: undefined, pruneEnabled: undefined, pruneAfterDays: undefined, limitBy: undefined, countFrom: undefined, expiresAtMs, ...(v.status === "Expired" && v.activatedAtMs ? { status: "Used" as const } : {}) });
  } else if (action === "pause" || action === "block") {
    updateVoucher(v.code, { hold: action === "pause" ? "paused" : "blocked" });
  } else if (action === "move") {
    if (!voucherMoveOn()) return no("Moving a voucher to another phone is not available yet.", 403);
    if (!oneHolder(v)) return no("This voucher is not tied to one phone, so it can be used on another one already.", 400);
    if (body.stop === true) stopMove(v);
    else allowMove(v, now);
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
    const { reward } = loyaltyProgress(rules, undefined);
    if (!reward) return no("Choose the reward package in the loyalty settings first.", 400);
    const key = loyaltyKey(v.code, active?.macAddress);
    if (!spendReward(key, rules, now)) return no("Not enough yet for a free voucher.", 400);
    const code = uniqueCode();
    addVoucher({
      code, password: null, packageName: reward.name, status: "Available", delivery: "Printed", saleType: "Giveaway",
      usedByCustomerId: null, redeemerPhone: null, agentId: v.agentId, batchId: null, serverIssuedMs: now,
      generatedAt: new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), generatedAtMs: now,
    });
    return NextResponse.json({ ok: true, rewardCode: code, packageName: reward.name });
  }
  if (action !== "end") refreshRow(v.code);
  const letInNow = LETS_IN.has(action) && letIn(v.code, now);
  return NextResponse.json({ ok: true, voucher: findVoucher(v.code), ...(letInNow ? { letIn: true } : {}) });
}
