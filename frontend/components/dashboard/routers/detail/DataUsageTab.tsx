"use client";

// This router's Data Usage tab: everything about the data that went through
// THIS router — live speed and who is online right now, how much was used
// today / this week / this month / ever, charts, busiest hours, top users,
// usage by package and recent sessions.
//
// The numbers come from the accounting the router itself reports to the
// HotspotPro server (see backend/src/server/routerUsage.ts), refreshed every few seconds.
// With a real router that report arrives every minute per customer, so the
// "live" speed is the average over the last minute, not an instant reading.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ArrowDown, ArrowUp, Clock, Database, FlaskConical, Link2, Radio, Trash2, Users } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useRouterUsage } from "./useRouterUsage";
import {
  PERIODS, ago, fmtBytes, fmtDuration, fmtRate, peakHours, periodBounds, periodTotals, rangeSeries, totalsBetween, withOlderDays,
  type PeriodId,
} from "./routerUsageMath";

const DOWN = "var(--hp-chart)";
const UP = "#f3f1ec";
const card = "rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]";

const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function Stat({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">{icon}{label}</p>
      <p className="mt-1 text-xl font-black text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-faint">{sub}</p>}
    </div>
  );
}

const split = (down: number, up: number) => `↓ ${fmtBytes(down)}   ↑ ${fmtBytes(up)}`;

export function DataUsageTab({ router }: { router: RouterInfo }) {
  const { data, error, busy, act } = useRouterUsage(router.ip);
  const [period, setPeriod] = useState<PeriodId>("7d");
  const [fromDay, setFromDay] = useState(() => isoDay(Date.now() - 6 * 86400000));
  const [toDay, setToDay] = useState(() => isoDay(Date.now()));
  const [tick, setTick] = useState(() => Date.now());

  // Clock for the "online for 12m 04s" counters and the "updated 3s ago" label.
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const hours = data?.hours;
  const olderDays = data?.days;
  const nowMs = data?.now ?? tick;
  const allHours = useMemo(() => withOlderDays(hours ?? [], olderDays), [hours, olderDays]);
  const periods = useMemo(() => periodTotals(hours ?? [], nowMs), [hours, nowMs]);
  const bounds = useMemo(() => periodBounds(period, nowMs, fromDay, toDay), [period, nowMs, fromDay, toDay]);
  const series = useMemo(() => rangeSeries(allHours, bounds.start, bounds.end), [allHours, bounds]);
  const picked = useMemo(() => totalsBetween(allHours, bounds.start, bounds.end), [allHours, bounds]);
  // Busiest hours follow the chosen period. Hour-by-hour detail is kept for 35 days, so longer periods use those.
  const peaks = useMemo(() => peakHours(hours ?? [], nowMs, bounds.start, bounds.end), [hours, nowMs, bounds]);
  const peaksCapped = bounds.start < nowMs - 35 * 86400000;

  const busiest = peaks.reduce((best, p) => (p.bytes > best.bytes ? p : best), peaks[0] ?? { label: "—", bytes: 0, sessions: 0 });

  if (!data) {
    return (
      <div className={card}>
        <p className="text-sm text-muted">{error ?? "Loading this router's data usage…"}</p>
      </div>
    );
  }

  const lastAgo = data.lastAccountingAt ? tick - Date.parse(data.lastAccountingAt) : null;
  const live = data.live;
  const totalAll = data.allTime.down + data.allTime.up;
  const maxPackage = Math.max(1, ...data.byPackage.map((p) => p.down + p.up));
  const maxUser = Math.max(1, ...data.topUsers.map((u) => u.down + u.up));
  const tooltipStyle = { borderRadius: 10, border: "1px solid var(--hp-line)", fontSize: 12 };

  return (
    <div className="space-y-5" data-testid="router-data-usage">
      {error && <p className="rounded-lg bg-tint px-4 py-2.5 text-sm text-ink">{error}</p>}

      {/* status line */}
      <div className="flex flex-wrap items-center gap-3">
        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ${live.fresh ? "bg-tint text-ink" : "bg-soft text-muted"}`}>
          <span className="relative flex h-2 w-2">
            {live.fresh && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${live.fresh ? "bg-primary" : "bg-faint"}`} />
          </span>
          {live.fresh ? "Live" : data.linked ? "Idle — nobody online" : "Waiting for the router's first report"}
        </span>
        <span className="text-xs text-faint">
          {lastAgo !== null ? `Last report from the router ${ago(lastAgo)}` : "No report from this router yet"} · refreshes every 5 seconds
        </span>
        {data.simulating && (
          <span className="rounded-full bg-tint px-3 py-1 text-xs font-bold text-ink">Showing SAMPLE traffic (test)</span>
        )}
      </div>

      {/* live now */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Download now" value={fmtRate(live.downBytesPerSec)} sub="all customers on this router" icon={<ArrowDown size={13} className="text-ink" />} />
        <Stat label="Upload now" value={fmtRate(live.upBytesPerSec)} sub="all customers on this router" icon={<ArrowUp size={13} className="text-ink" />} />
        <Stat label="Customers online" value={String(live.online)} sub={`${fmtBytes(live.sessionDown + live.sessionUp)} used in their current sessions`} icon={<Users size={13} />} />
        <Stat label="Average session" value={data.avgSessionSeconds ? fmtDuration(data.avgSessionSeconds) : "—"} sub={`${data.sessions30d} session${data.sessions30d === 1 ? "" : "s"} in the last 30 days`} icon={<Clock size={13} />} />
      </div>

      {/* totals */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Today", t: periods.today },
          { label: "This week", t: periods.week },
          { label: "This month", t: periods.month },
          { label: "All time", t: { down: data.allTime.down, up: data.allTime.up, total: totalAll, starts: 0 } },
        ].map(({ label, t }) => (
          <Stat key={label} label={`Data used — ${label}`} value={fmtBytes(t.total)} sub={split(t.down, t.up)} icon={<Database size={13} />} />
        ))}
      </div>

      {/* usage over time */}
      <article className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink">Data used over time</h3>
            <p className="text-xs text-faint">Download and upload through this router, in your local time.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2" data-testid="usage-period">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodId)}
              aria-label="Period"
              className="h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink"
            >
              {PERIODS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
            {period === "custom" && (
              <span className="flex items-center gap-1.5 text-xs text-muted" data-testid="usage-custom-dates">
                <input type="date" value={fromDay} max={toDay} onChange={(e) => setFromDay(e.target.value)} aria-label="From" className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink" />
                to
                <input type="date" value={toDay} min={fromDay} max={isoDay(nowMs)} onChange={(e) => setToDay(e.target.value)} aria-label="To" className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink" />
              </span>
            )}
          </div>
        </div>
        <p className="mb-3 text-sm text-ink" data-testid="usage-period-total">
          <span className="font-bold">{fmtBytes(picked.total)}</span>
          <span className="ml-2 text-xs text-muted">{split(picked.down, picked.up)} · {picked.starts} session{picked.starts === 1 ? "" : "s"} started</span>
        </p>
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ left: 0, right: 8, top: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} interval="preserveStartEnd" minTickGap={14} />
              <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} tickFormatter={(v: number) => fmtBytes(v)} width={64} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => fmtBytes(Number(v))} cursor={{ fill: "var(--hp-soft)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="down" name="Download" stackId="u" fill={DOWN} />
              <Bar dataKey="up" name="Upload" stackId="u" fill={UP} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </article>

      {/* customers online now */}
      <article className={card}>
        <p className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
          <Radio size={16} className="text-ink" />
          Online now on this router ({data.online.length})
        </p>
        {data.online.length === 0 ? (
          <p className="text-sm text-faint">Nobody is connected through this router right now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  {["Voucher / user", "Package", "Device", "Online for", "Download", "Upload", "Speed now", "Data left"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.online.map((s) => {
                  const fresh = tick - Date.parse(s.updatedAt) < 3 * 60 * 1000;
                  const seconds = s.seconds + (fresh ? Math.max(0, (tick - Date.parse(s.updatedAt)) / 1000) : 0);
                  return (
                    <tr key={s.id} className="border-t border-line-soft">
                      <td className="px-3 py-2.5 font-semibold text-ink">{s.username}{s.phone && <span className="ml-2 text-xs font-normal text-faint">{s.phone}</span>}</td>
                      <td className="px-3 py-2.5 text-ink-2">{s.package}</td>
                      <td className="px-3 py-2.5 text-xs text-muted">{s.mac || "—"}{s.ip && <span className="block text-faint">{s.ip}</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{fmtDuration(seconds)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink">{fmtBytes(s.down)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink">{fmtBytes(s.up)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-2">↓ {fmtRate(s.rateDown)}<span className="block">↑ {fmtRate(s.rateUp)}</span></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{s.dataLeft === null ? "Unlimited" : fmtBytes(s.dataLeft)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* peak hours */}
        <article className={card}>
          <h3 className="text-base font-bold text-ink">Busiest hours</h3>
          <p className="mb-4 text-xs text-faint">
            Data by hour of the day, {PERIODS.find((p) => p.id === period)?.label.toLowerCase() ?? "chosen period"}{peaksCapped ? " (hour detail covers the last 35 days)" : ""}{busiest.bytes > 0 ? ` — busiest around ${busiest.label} (${fmtBytes(busiest.bytes)})` : ""}.
          </p>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peaks}>
                <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} interval={2} />
                <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} tickFormatter={(v: number) => fmtBytes(v)} width={64} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => fmtBytes(Number(v))} cursor={{ fill: "var(--hp-soft)" }} />
                <Bar dataKey="bytes" name="Data" fill={DOWN} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* by package */}
        <article className={card}>
          <h3 className="text-base font-bold text-ink">Usage by package</h3>
          <p className="mb-4 text-xs text-faint">Last 30 days of sessions on this router.</p>
          {data.byPackage.length === 0 ? (
            <p className="text-sm text-faint">No sessions yet.</p>
          ) : (
            <div className="space-y-3">
              {data.byPackage.map((p) => (
                <div key={p.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-semibold text-ink">{p.name}</span>
                    <span className="text-ink-2">{fmtBytes(p.down + p.up)} · {p.sessions} session{p.sessions === 1 ? "" : "s"}</span>
                  </div>
                  <div className="h-2 rounded-full bg-soft">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(2, ((p.down + p.up) / maxPackage) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>

      {/* top users */}
      <article className={card}>
        <h3 className="mb-1 text-base font-bold text-ink">Top users (last 30 days)</h3>
        <p className="mb-3 text-xs text-faint">Who used the most data through this router.</p>
        {data.topUsers.length === 0 ? (
          <p className="text-sm text-faint">No users yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  {["Voucher / user", "Package", "Sessions", "Download", "Upload", "Total", "Last seen"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.topUsers.map((u) => (
                  <tr key={u.username} className="border-t border-line-soft">
                    <td className="px-3 py-2.5 font-semibold text-ink">{u.username}{u.phone && <span className="ml-2 text-xs font-normal text-faint">{u.phone}</span>}</td>
                    <td className="px-3 py-2.5 text-ink-2">{u.package}</td>
                    <td className="px-3 py-2.5 text-ink-2">{u.sessions}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{fmtBytes(u.down)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{fmtBytes(u.up)}</td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-ink">{fmtBytes(u.down + u.up)}</span>
                      <div className="mt-1 h-1.5 w-24 rounded-full bg-soft"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${((u.down + u.up) / maxUser) * 100}%` }} /></div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{ago(tick - Date.parse(u.lastSeen))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* recent sessions */}
      <article className={card}>
        <h3 className="mb-3 text-base font-bold text-ink">Recent sessions</h3>
        {data.recent.length === 0 ? (
          <p className="text-sm text-faint">No sessions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  {["Voucher / user", "Package", "Started", "Length", "Download", "Upload", "Status"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.recent.map((s) => (
                  <tr key={s.id} className="border-t border-line-soft">
                    <td className="px-3 py-2.5 font-semibold text-ink">{s.username}</td>
                    <td className="px-3 py-2.5 text-ink-2">{s.package}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{new Date(s.startedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{fmtDuration(s.seconds)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{fmtBytes(s.down)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{fmtBytes(s.up)}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s.ended ? "bg-soft text-muted" : "bg-tint text-ink"}`}>{s.ended ? "Ended" : "Online"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* unmatched reports + test tools (test copies only) */}
      {((!data.linked && data.unlinked.length > 0) || data.canSimulate) && (
      <article className={card}>
        {!data.linked && data.unlinked.length > 0 && (
          <div className="rounded-lg bg-tint p-4 text-sm text-ink">
            <p className="font-semibold">Reports are arriving from a router that isn&apos;t matched to any router in the app.</p>
            <p className="mt-1 text-xs">Is one of these this router ({router.name})? Link it and its usage will appear here.</p>
            <ul className="mt-3 space-y-2">
              {data.unlinked.map((u) => (
                <li key={u.key} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-ink">
                  <span className="text-sm">
                    <strong>{u.identifier || "(no name)"}</strong> <span className="text-muted">from {u.source} · {ago(tick - Date.parse(u.lastSeen))}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act({ action: "link", key: u.key })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                  >
                    <Link2 size={13} /> This is {router.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {data.canSimulate && (
          <div className="mt-4 flex flex-wrap first:mt-0 items-center gap-3 rounded-lg bg-soft-2 p-4">
            <FlaskConical size={18} className="text-ink" />
            <p className="min-w-[220px] flex-1 text-sm text-ink-2">
              <strong className="text-ink">Try it without a router.</strong> Fill this page with two weeks of sample traffic and a few sample customers whose numbers keep moving. Test only — remove it before going live.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void act({ action: "simulate" })}
              data-testid="usage-simulate"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              {data.simulating ? "Restart sample traffic" : "Show sample traffic"}
            </button>
            {data.simulating && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void act({ action: "clear-test" })}
                data-testid="usage-clear-test"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-bold text-ink-2 hover:bg-soft disabled:opacity-60"
              >
                <Trash2 size={14} /> Remove sample data
              </button>
            )}
          </div>
        )}
      </article>
      )}
    </div>
  );
}
