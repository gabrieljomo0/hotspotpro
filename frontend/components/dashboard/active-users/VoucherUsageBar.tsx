"use client";

// One voucher's life as bars: across the days it was bought for, green while the customer was
// online (logged in and on the Wi-Fi), red while they were not, grey for time still ahead.
// A second bar shows the data allowance used. Online times come from the server's voucher
// presence log (the router's 2s ping); data from the voucher's recorded usage.

import { voucherDataCap, voucherParts } from "@/components/dashboard/vouchers/voucherLeft";
import { dataText as fmtBytes, MB } from "@/lib/dataSize";
import { useEffect, useMemo, useState } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { Package } from "@/components/dashboard/shared/types";

type Interval = { from: number; to: number | null; router: string };
const SILENT_MS = 45_000;
const UNIT_SECONDS: Record<string, number> = { Minutes: 60, Hours: 3600, Days: 86400, Weeks: 604800, Months: 2592000 };
const COLOR = { on: "#16a34a", off: "#dc2626", ahead: "#e5e5e5" };

function packageMs(pkg: Package | undefined) {
  if (!pkg) return 86400000;
  return Math.round((pkg.durationValue || 1) * (UNIT_SECONDS[pkg.durationUnit] ?? 86400)) * 1000;
}


function fmtLength(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

function fmtWhen(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function VoucherUsageBar({ code, dataUsedMb }: { code: string; dataUsedMb?: number }) {
  const { vouchers, packages, routers, onlineCodes } = useDashboard();
  const voucher = vouchers.find((v) => v.code.toUpperCase() === code.toUpperCase());
  const pkg = packages.find((p) => p.name === voucher?.packageName);
  const [intervals, setIntervals] = useState<Interval[]>([]);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/state/voucherPresence", { credentials: "same-origin", cache: "no-store" });
        const body = res.ok ? ((await res.json()) as { value?: Record<string, Interval[]> }) : null;
        if (alive) {
          setIntervals(body?.value?.[code.toUpperCase()] ?? []);
          // The server's clock: this computer may run minutes behind, which drew an online customer as off.
          setNow(Date.parse(res.headers.get("date") ?? "") || Date.now());
        }
      } catch {
        if (alive) setNow(Date.now());
      }
    };
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 15_000);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [code]);

  const view = useMemo(() => {
    const start = voucher?.activatedAtMs;
    if (!start || !now) return null;
    // Data only: no end to draw, so the bar runs up to now.
    const noTime = !voucherParts(voucher, pkg).time;
    const end = noTime ? Math.max(now, start + 1) : voucher.expiresAtMs ?? start + packageMs(pkg);
    const span = Math.max(1, end - start);
    const nowIn = Math.min(Math.max(now, start), end);
    // An interval still open ends where its router last checked in, if the router went quiet.
    const lastBeat = (ip: string) => (routers.find((r) => r.ip === ip) as { lastBeatMs?: number } | undefined)?.lastBeatMs;
    const online = intervals
      .map((i) => {
        let to = i.to ?? now;
        const beat = lastBeat(i.router);
        if (i.to === null && beat && now - beat > SILENT_MS) to = beat;
        return { from: Math.max(i.from, start), to: Math.min(to, nowIn) };
      })
      .filter((i) => i.to > i.from)
      .sort((a, b) => a.from - b.from);
    // Segments: green online, red offline up to now, grey ahead.
    const segs: { kind: "on" | "off" | "ahead"; from: number; to: number }[] = [];
    let cursor = start;
    for (const o of online) {
      // Under a minute is the phone signing in or connecting again, not time away.
      const away = o.from - cursor > 60_000;
      if (away) segs.push({ kind: "off", from: cursor, to: o.from });
      segs.push({ kind: "on", from: away ? o.from : cursor, to: Math.max(o.to, cursor) });
      cursor = Math.max(cursor, o.to);
    }
    if (nowIn - cursor > (online.length ? 60_000 : 0)) segs.push({ kind: "off", from: cursor, to: nowIn });
    if (end > nowIn) segs.push({ kind: "ahead", from: nowIn, to: end });
    const onMs = online.reduce((n, o) => n + (o.to - o.from), 0);
    const cap = voucherDataCap(voucher, pkg);
    const used = typeof voucher?.bytesUsed === "number" ? voucher.bytesUsed : (dataUsedMb ?? 0) * MB;
    return { start, end, span, segs, onMs, timePct: Math.round(((nowIn - start) / span) * 100), cap, used, noTime, expired: noTime ? voucher.status === "Expired" : now >= end };
  }, [voucher, pkg, intervals, now, routers, dataUsedMb]);

  // The same live answer as everywhere else (Active Users, Vouchers), so two labels never disagree.
  const isOnline = onlineCodes.has(code.toUpperCase()) && !view?.expired;

  if (!voucher) return null;
  if (!view) {
    return (
      <section data-testid="voucher-usage-bar" className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="text-base font-bold text-ink">Voucher usage</h2>
        <p className="mt-1 text-sm text-muted">This voucher has not been used to log in yet, so its time has not started.</p>
      </section>
    );
  }

  return (
    <section data-testid="voucher-usage-bar" className="rounded-2xl border border-line bg-surface p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold text-ink">Voucher usage</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${isOnline ? "is-on-chip" : "is-off-chip"}`}>
          {view.expired ? "Finished" : isOnline ? "Online now" : "Offline now"}
        </span>
        <span className="ml-auto text-xs text-muted">
          {pkg?.name ?? voucher.packageName} · {view.noTime ? "Unlimited time" : `${fmtLength(view.span)} bought`}
        </span>
      </div>

      <p className="mt-4 text-xs font-semibold text-ink-2">Time {view.noTime ? "(unlimited)" : `(${view.timePct}% gone)`}</p>
      <div className="mt-1 flex h-8 w-full overflow-hidden rounded-md" role="img" aria-label="Online and offline over the voucher's time">
        {view.segs.map((s) => (
          <div
            key={`${s.kind}-${s.from}`}
            style={{ width: `${((s.to - s.from) / view.span) * 100}%`, backgroundColor: COLOR[s.kind] }}
            title={`${s.kind === "on" ? "Online" : s.kind === "off" ? "Offline" : "Still ahead"}: ${fmtWhen(s.from)} – ${fmtWhen(s.to)} (${fmtLength(s.to - s.from)})`}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-faint">
        <span>First login {fmtWhen(view.start)}</span>
        <span>{view.noTime ? "Now" : `Ends ${fmtWhen(view.end)}`}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR.on }} />Online {fmtLength(view.onMs)}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR.off }} />Offline</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COLOR.ahead }} />Time left</span>
      </div>

      <p className="mt-4 text-xs font-semibold text-ink-2">
        Data {view.cap ? `(${Math.min(100, Math.round((view.used / view.cap) * 100))}% used)` : "(unlimited)"}
      </p>
      {view.cap ? (
        <div className="mt-1 h-4 w-full overflow-hidden rounded-md" style={{ backgroundColor: COLOR.ahead }}>
          <div className="h-full" style={{ width: `${Math.min(100, (view.used / view.cap) * 100)}%`, backgroundColor: view.used >= view.cap ? COLOR.off : COLOR.on }} />
        </div>
      ) : null}
      <p className="mt-1 text-xs text-muted">
        {fmtBytes(view.used)} used{view.cap ? ` of ${fmtBytes(view.cap)}` : ""}
      </p>
    </section>
  );
}
