"use client";

// Data Usage: only real numbers. Every figure comes from the RADIUS accounting the routers send
// (start / every 30s / stop for each customer session), via /api/routers/usage, refreshed every 5s.
// Download = data sent TO the customer, Upload = data the customer sent. Nothing here is estimated.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDown, ArrowUp, Radio, Router as RouterIcon, Users } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ActionPageLayout } from "@/components/dashboard/shared/ActionPageLayout";
import { ClearDataUsageHistoryButton } from "@/components/dashboard/analytics/data-usage/ClearDataUsageHistoryButton";
import type { RouterUsage } from "@/components/dashboard/routers/detail/routerUsageTypes";
import {
  dailySeries,
  fmtBytes,
  fmtDuration,
  fmtRate,
  hourlySeries,
  periodTotals,
  type Hour,
} from "@/components/dashboard/routers/detail/routerUsageMath";

type Timeframe = "Today" | "Week" | "Month";
const REFRESH_MS = 5000;

/** Polls the real usage of every router on the account. */
function useAllRouterUsage(ips: string[]) {
  const [byIp, setByIp] = useState<Record<string, RouterUsage>>({});
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fetchedAt, setFetchedAt] = useState(0);
  const alive = useRef(true);
  const key = ips.join("|");

  const load = useCallback(async () => {
    const list = key ? key.split("|") : [];
    try {
      const rows = await Promise.all(
        list.map(async (ip) => {
          const response = await fetch(`/api/routers/usage?ip=${encodeURIComponent(ip)}`, { cache: "no-store", credentials: "same-origin" });
          if (response.status === 401) throw new Error("Please sign in again to see usage.");
          if (!response.ok) return null;
          return [ip, (await response.json()) as RouterUsage] as const;
        }),
      );
      if (!alive.current) return;
      setByIp(Object.fromEntries(rows.filter((r): r is readonly [string, RouterUsage] => r !== null)));
      setFetchedAt(Date.now());
      setError(null);
    } catch (e) {
      if (alive.current) setError((e as Error).message || "Could not reach the server.");
    } finally {
      if (alive.current) setLoaded(true);
    }
  }, [key]);

  useEffect(() => {
    alive.current = true;
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, REFRESH_MS);
    return () => {
      alive.current = false;
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [load]);

  return { byIp, error, loaded, fetchedAt };
}

/** Add several routers' hourly rows together. */
function mergeHours(list: Hour[][], resetAtMs: number | null): Hour[] {
  const merged = new Map<string, Hour>();
  for (const hours of list) {
    for (const h of hours) {
      if (resetAtMs && Date.parse(`${h.h}:00:00Z`) + 3600000 <= resetAtMs) continue;
      const m = merged.get(h.h) ?? { h: h.h, down: 0, up: 0, starts: 0 };
      m.down += h.down;
      m.up += h.up;
      m.starts += h.starts;
      merged.set(h.h, m);
    }
  }
  return [...merged.values()].sort((a, b) => (a.h < b.h ? -1 : 1));
}

/** Chart values in MB so the axis reads naturally; the tooltip shows exact sizes. */
const toMb = (n: number) => Math.round((n / 1048576) * 100) / 100;

function Stat({ label, value, note, icon }: { label: string; value: string; note?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[#e6e6e6] bg-white p-4">
      <p className="flex items-center gap-1.5 text-xs text-[#737373]">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-lg font-bold text-[#1a1a1a]">{value}</p>
      {note && <p className="mt-0.5 text-xs text-[#a3a3a3]">{note}</p>}
    </div>
  );
}

export default function DataUsagePage() {
  const { routers, dataUsageResetAt, clearDataUsageHistory } = useDashboard();
  const [mode, setMode] = useState<"live" | "historical">("live");
  const [timeframe, setTimeframe] = useState<Timeframe>("Today");
  const [scopeIp, setScopeIp] = useState<string>("all");

  const ips = useMemo(() => routers.map((r) => r.ip).sort(), [routers]);
  const { byIp, error, loaded, fetchedAt } = useAllRouterUsage(ips);
  const resetAtMs = dataUsageResetAt ? Date.parse(dataUsageResetAt) : null;

  const scoped = useMemo(
    () => Object.entries(byIp).filter(([ip]) => scopeIp === "all" || ip === scopeIp).map(([, u]) => u),
    [byIp, scopeIp],
  );
  const now = scoped[0]?.now ?? fetchedAt;
  const hours = useMemo(() => mergeHours(scoped.map((u) => u.hours), resetAtMs), [scoped, resetAtMs]);
  const totals = periodTotals(hours, now);
  const current = timeframe === "Today" ? totals.today : timeframe === "Week" ? totals.week : totals.month;

  const series = useMemo(() => {
    const points = timeframe === "Today" ? hourlySeries(hours, now) : dailySeries(hours, now, timeframe === "Week" ? 7 : 30);
    return points.map((p) => ({ label: p.label, download: toMb(p.down), upload: toMb(p.up), downBytes: p.down, upBytes: p.up }));
  }, [hours, now, timeframe]);

  const online = scoped.flatMap((u) => u.online.map((row) => ({ ...row, routerIp: u.router?.ip ?? "" })));
  const liveDown = scoped.reduce((n, u) => n + u.live.downBytesPerSec, 0);
  const liveUp = scoped.reduce((n, u) => n + u.live.upBytesPerSec, 0);
  const sessionDown = scoped.reduce((n, u) => n + u.live.sessionDown, 0);
  const sessionUp = scoped.reduce((n, u) => n + u.live.sessionUp, 0);
  const lastHeard = scoped.map((u) => u.lastAccountingAt).filter(Boolean).sort().pop() ?? null;
  const linked = scoped.some((u) => u.linked);

  const byPackage = useMemo(() => {
    const m = new Map<string, { down: number; up: number; sessions: number }>();
    for (const u of scoped) {
      for (const p of u.byPackage) {
        const row = m.get(p.name) ?? { down: 0, up: 0, sessions: 0 };
        row.down += p.down;
        row.up += p.up;
        row.sessions += p.sessions;
        m.set(p.name, row);
      }
    }
    return [...m.entries()].sort((a, b) => b[1].down + b[1].up - (a[1].down + a[1].up));
  }, [scoped]);

  const topUsers = useMemo(
    () => scoped.flatMap((u) => u.topUsers).sort((a, b) => b.down + b.up - (a.down + a.up)).slice(0, 10),
    [scoped],
  );

  const routerName = (ip: string) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip;

  return (
    <ActionPageLayout
      eyebrow="Analytics"
      title="Data Usage"
      subtitle="Real download and upload, as your routers report it."
      backHref="/dashboards"
      backLabel="Back to Dashboard"
      wide
    >
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex overflow-hidden rounded-lg border border-[#e6e6e6] text-sm">
          <button
            type="button"
            onClick={() => setMode("live")}
            className={`flex items-center gap-1.5 px-4 py-2.5 font-semibold ${mode === "live" ? "bg-red-50 text-red-600" : "bg-white text-[#737373]"}`}
          >
            <Radio size={14} />
            Live
          </button>
          <button
            type="button"
            onClick={() => setMode("historical")}
            className={`px-4 py-2.5 font-semibold ${mode === "historical" ? "bg-[#f4f4f4] text-[#1a1a1a]" : "bg-white text-[#737373]"}`}
          >
            History
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#525252]">
          <RouterIcon size={15} />
          <select
            value={scopeIp}
            onChange={(e) => setScopeIp(e.target.value)}
            className="rounded-lg border border-[#e6e6e6] bg-white px-3 py-2 text-sm"
            aria-label="Router"
          >
            <option value="all">All routers</option>
            {routers.map((r) => (
              <option key={r.ip} value={r.ip}>
                {r.name.split(" (")[0]}
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto text-xs text-[#a3a3a3]">
          {lastHeard ? `Last report from router: ${new Date(lastHeard).toLocaleTimeString()}` : loaded ? "No usage reported yet" : "Loading…"}
        </span>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loaded && !linked && !error && (
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No router has sent usage yet. Usage appears once a customer logs in with a voucher (RADIUS accounting).
        </p>
      )}

      {mode === "live" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Online now" value={String(online.length)} icon={<Users size={13} />} />
            <Stat label="Download speed now" value={fmtRate(liveDown)} icon={<ArrowDown size={13} />} />
            <Stat label="Upload speed now" value={fmtRate(liveUp)} icon={<ArrowUp size={13} />} />
            <Stat
              label="Used in open sessions"
              value={fmtBytes(sessionDown + sessionUp)}
              note={`${fmtBytes(sessionDown)} down · ${fmtBytes(sessionUp)} up`}
            />
          </div>

          <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
            <h3 className="border-b border-[#f4f4f4] px-5 py-3 text-base font-bold">Customers online</h3>
            {online.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[#a3a3a3]">Nobody is online right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#fafafa] text-left text-xs text-[#737373]">
                    <tr>
                      <th className="px-5 py-2">Voucher</th>
                      <th className="px-3 py-2">Package</th>
                      {scopeIp === "all" && <th className="px-3 py-2">Router</th>}
                      <th className="px-3 py-2">Time online</th>
                      <th className="px-3 py-2">Download</th>
                      <th className="px-3 py-2">Upload</th>
                      <th className="px-3 py-2">Speed now</th>
                      <th className="px-3 py-2">Data left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {online.map((row) => (
                      <tr key={row.id} className="border-t border-[#f4f4f4]">
                        <td className="px-5 py-2 font-mono font-semibold">{row.username}</td>
                        <td className="px-3 py-2">{row.package}</td>
                        {scopeIp === "all" && <td className="px-3 py-2">{routerName(row.routerIp)}</td>}
                        <td className="px-3 py-2">{fmtDuration(row.seconds)}</td>
                        <td className="px-3 py-2">{fmtBytes(row.down)}</td>
                        <td className="px-3 py-2">{fmtBytes(row.up)}</td>
                        <td className="px-3 py-2 text-xs text-[#525252]">
                          ↓ {fmtRate(row.rateDown)} · ↑ {fmtRate(row.rateUp)}
                        </td>
                        <td className="px-3 py-2">{row.dataLeft === null ? "Unlimited" : fmtBytes(row.dataLeft)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          {scopeIp === "all" && (
            <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
              <h3 className="border-b border-[#f4f4f4] px-5 py-3 text-base font-bold">By router, right now</h3>
              <table className="w-full text-sm">
                <thead className="bg-[#fafafa] text-left text-xs text-[#737373]">
                  <tr>
                    <th className="px-5 py-2">Router</th>
                    <th className="px-3 py-2">Online</th>
                    <th className="px-3 py-2">Download speed</th>
                    <th className="px-3 py-2">Upload speed</th>
                    <th className="px-3 py-2">Today</th>
                  </tr>
                </thead>
                <tbody>
                  {routers.map((r) => {
                    const u = byIp[r.ip];
                    const today = u ? periodTotals(mergeHours([u.hours], resetAtMs), u.now).today : null;
                    return (
                      <tr key={r.ip} className="border-t border-[#f4f4f4]">
                        <td className="px-5 py-2 font-semibold">{r.name.split(" (")[0]}</td>
                        <td className="px-3 py-2">{u ? u.live.online : "—"}</td>
                        <td className="px-3 py-2">{u ? fmtRate(u.live.downBytesPerSec) : "—"}</td>
                        <td className="px-3 py-2">{u ? fmtRate(u.live.upBytesPerSec) : "—"}</td>
                        <td className="px-3 py-2">{today ? `${fmtBytes(today.down)} ↓ · ${fmtBytes(today.up)} ↑` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </article>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Today" value={fmtBytes(totals.today.total)} note={`${fmtBytes(totals.today.down)} down · ${fmtBytes(totals.today.up)} up`} />
            <Stat label="This week" value={fmtBytes(totals.week.total)} note={`${fmtBytes(totals.week.down)} down · ${fmtBytes(totals.week.up)} up`} />
            <Stat label="This month" value={fmtBytes(totals.month.total)} note={`${fmtBytes(totals.month.down)} down · ${fmtBytes(totals.month.up)} up`} />
            <Stat
              label={`Sessions (${timeframe.toLowerCase()})`}
              value={String(current.starts)}
              note={current.starts ? `${fmtBytes(current.total / current.starts)} per session` : undefined}
            />
          </div>

          <article className="rounded-2xl border border-[#e6e6e6] bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold">Usage trend</h3>
              <div className="flex overflow-hidden rounded-lg border border-[#e6e6e6] text-xs">
                {(["Today", "Week", "Month"] as Timeframe[]).map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => setTimeframe(t)}
                    className={`px-3 py-2 font-semibold ${timeframe === t ? "bg-[#f4f4f4] text-[#1a1a1a]" : "bg-white text-[#737373]"}`}
                  >
                    {t === "Today" ? "Last 24 hours" : t === "Week" ? "Last 7 days" : "Last 30 days"}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={timeframe === "Today" ? 2 : timeframe === "Month" ? 3 : 0} />
                  <YAxis tick={{ fontSize: 12 }} unit=" MB" width={70} />
                  <Tooltip
                    formatter={(_value, name, item) => {
                      const p = item.payload as { downBytes: number; upBytes: number };
                      return [fmtBytes(name === "Download" ? p.downBytes : p.upBytes), name];
                    }}
                  />
                  <Bar dataKey="download" name="Download" stackId="a" fill="#1a1a1a" />
                  <Bar dataKey="upload" name="Upload" stackId="a" fill="#a3a3a3" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex gap-4 text-xs text-[#525252]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#1a1a1a]" />
                Download (to customers)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#a3a3a3]" />
                Upload (from customers)
              </span>
            </div>
          </article>

          <div className="grid gap-5 lg:grid-cols-2">
            <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
              <h3 className="border-b border-[#f4f4f4] px-5 py-3 text-base font-bold">By package (last 30 days)</h3>
              {byPackage.length === 0 ? (
                <p className="px-5 py-6 text-sm text-[#a3a3a3]">No sessions yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody>
                    {byPackage.map(([name, p]) => (
                      <tr key={name} className="border-t border-[#f4f4f4] first:border-t-0">
                        <td className="px-5 py-2 font-semibold">{name}</td>
                        <td className="px-3 py-2 text-[#525252]">{p.sessions} session{p.sessions === 1 ? "" : "s"}</td>
                        <td className="px-3 py-2">{fmtBytes(p.down)} ↓</td>
                        <td className="px-3 py-2">{fmtBytes(p.up)} ↑</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </article>
            <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white">
              <h3 className="border-b border-[#f4f4f4] px-5 py-3 text-base font-bold">Top users (last 30 days)</h3>
              {topUsers.length === 0 ? (
                <p className="px-5 py-6 text-sm text-[#a3a3a3]">No sessions yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody>
                    {topUsers.map((u) => (
                      <tr key={u.username} className="border-t border-[#f4f4f4] first:border-t-0">
                        <td className="px-5 py-2 font-mono font-semibold">{u.username}</td>
                        <td className="px-3 py-2 text-[#525252]">{u.package}</td>
                        <td className="px-3 py-2">{fmtBytes(u.down)} ↓</td>
                        <td className="px-3 py-2">{fmtBytes(u.up)} ↑</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </article>
          </div>

          <ClearDataUsageHistoryButton resetAt={dataUsageResetAt} onClear={clearDataUsageHistory} />
        </div>
      )}
    </ActionPageLayout>
  );
}
