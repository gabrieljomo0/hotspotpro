"use client";

// This router's Reports tab: everything from the first record to today, easy to read.
//  - money in (online payments on its portal + vouchers first used on it) and data used, for any period
//  - month by month, from the first month to this one
//  - every sale, and a timeline of sales, customer logins and router events
// Sales and events come from /api/routers/report; data used from the same feed as the Data Usage tab.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, Database, Download, LogIn, Receipt, Router as RouterIcon } from "lucide-react";

import { money } from "@/components/dashboard/shared/currency";
import { useRouterUsage } from "./useRouterUsage";
import {
  PERIODS, fmtBytes, periodBounds, rangeSeries, totalsBetween, withOlderDays, type Hour, type PeriodId,
} from "./routerUsageMath";

type Sale = { at: string; amount: number; currency: string; packageName: string; how: "online" | "voucher"; code: string; by: string; free: boolean };
type Event = { at: string; kind: "sale" | "login" | "router"; text: string };
type Report = { routerName: string; currency: string; sales: Sale[]; events: Event[]; since: string | null };

type Choice = PeriodId | "all";
const CHOICES: { id: Choice; label: string }[] = [{ id: "all", label: "All time" }, ...PERIODS];

const card = "rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]";
const selectClass = "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink";
const tooltipStyle = { borderRadius: 10, border: "1px solid var(--hp-line)", fontSize: 12 };
const PAGE = 50;

const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const when = (iso: string) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const monthKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString([], { month: "long", year: "numeric" });
};
const hourMsOf = (h: string) => Date.parse(`${h}:00:00Z`);

function useReport(routerIp: string) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(`/api/routers/report?ip=${encodeURIComponent(routerIp)}`, { cache: "no-store", credentials: "same-origin" })
        .then(async (r) => {
          if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? "Could not load the report.");
          return r.json() as Promise<Report>;
        })
        .then((body) => {
          if (!stop) { setReport(body); setError(null); }
        })
        .catch((e: Error) => {
          if (!stop) setError(e.message);
        });
    load();
    const id = window.setInterval(load, 30000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [routerIp]);
  return { report, error };
}

function Tile({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">{icon}{label}</p>
      <p className="mt-1 text-2xl font-black text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-faint">{sub}</p>
    </div>
  );
}

function downloadCsv(name: string, rows: (string | number)[][]) {
  const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsTab({ routerIp }: { routerIp: string }) {
  const { data } = useRouterUsage(routerIp, 30000);
  const { report, error } = useReport(routerIp);
  const [choice, setChoice] = useState<Choice>("all");
  const [fromDay, setFromDay] = useState(() => isoDay(Date.now() - 29 * 86400000));
  const [toDay, setToDay] = useState(() => isoDay(Date.now()));
  const [salesShown, setSalesShown] = useState(PAGE);
  const [eventKind, setEventKind] = useState<"all" | Event["kind"]>("all");
  const [eventsShown, setEventsShown] = useState(PAGE);

  const [openedAt] = useState(() => Date.now());
  const nowMs = data?.now ?? openedAt;
  const hours = useMemo(() => withOlderDays(data?.hours ?? [], data?.days), [data?.hours, data?.days]);
  const sales = useMemo(() => report?.sales ?? [], [report]);

  // The first day this router has anything: a sale, an event or data.
  const firstMs = useMemo(() => {
    const since = report?.since;
    const candidates = [since ? Date.parse(since) : NaN, hours[0] ? hourMsOf(hours[0].h) : NaN].filter((n) => Number.isFinite(n));
    return candidates.length ? Math.min(...candidates) : nowMs;
  }, [report, hours, nowMs]);

  const bounds = useMemo(() => {
    if (choice === "all") {
      const d = new Date(firstMs);
      return { start: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), end: nowMs + 1 };
    }
    return periodBounds(choice, nowMs, fromDay, toDay);
  }, [choice, firstMs, nowMs, fromDay, toDay]);
  const periodSales = useMemo(
    () => sales.filter((s) => Date.parse(s.at) >= bounds.start && Date.parse(s.at) < bounds.end),
    [sales, bounds],
  );
  const revenue = periodSales.reduce((n, s) => n + s.amount, 0);
  const sold = periodSales.filter((s) => !s.free).length;
  const freeCount = periodSales.length - sold;
  const onlineCount = periodSales.filter((s) => s.how === "online").length;
  const data_ = useMemo(() => totalsBetween(hours, bounds.start, bounds.end), [hours, bounds]);
  const allRevenue = sales.reduce((n, s) => n + s.amount, 0);
  const allData = (data?.allTime.down ?? 0) + (data?.allTime.up ?? 0);

  // Charts: sales go through the same bucketing as data (an "hour" row per sale).
  const saleHours: Hour[] = useMemo(() => sales.map((s) => ({ h: new Date(s.at).toISOString().slice(0, 13), down: s.amount, up: 0, starts: 1 })), [sales]);
  const moneySeries = useMemo(() => rangeSeries(saleHours, bounds.start, bounds.end).map((p) => ({ label: p.label, amount: Math.round(p.down * 100) / 100 })), [saleHours, bounds]);
  const dataSeries = useMemo(() => rangeSeries(hours, bounds.start, bounds.end).map((p) => ({ label: p.label, used: p.down + p.up })), [hours, bounds]);

  // Month by month, newest first, from the first month this router has anything to this one.
  const months = useMemo(() => {
    const rows = new Map<string, { revenue: number; sold: number; free: number; data: number; logins: number }>();
    const row = (k: string) => {
      let r = rows.get(k);
      if (!r) { r = { revenue: 0, sold: 0, free: 0, data: 0, logins: 0 }; rows.set(k, r); }
      return r;
    };
    for (let t = new Date(new Date(firstMs).getFullYear(), new Date(firstMs).getMonth(), 1); t.getTime() <= nowMs; t = new Date(t.getFullYear(), t.getMonth() + 1, 1)) row(monthKey(t.getTime()));
    for (const s of sales) {
      const r = row(monthKey(Date.parse(s.at)));
      r.revenue += s.amount;
      if (s.free) r.free += 1; else r.sold += 1;
    }
    for (const h of hours) {
      const r = row(monthKey(hourMsOf(h.h)));
      r.data += h.down + h.up;
      r.logins += h.starts;
    }
    return [...rows.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  }, [sales, hours, firstMs, nowMs]);

  const events = useMemo(
    () => (report?.events ?? []).filter((e) => Date.parse(e.at) >= bounds.start && Date.parse(e.at) < bounds.end && (eventKind === "all" || e.kind === eventKind)),
    [report, bounds, eventKind],
  );

  const periodName = choice === "custom" ? `${fromDay} to ${toDay}` : CHOICES.find((c) => c.id === choice)?.label ?? "";

  if (!report && !data) {
    return <div className={card}><p className="text-sm text-muted">{error ?? "Loading this router's report…"}</p></div>;
  }

  return (
    <div className="space-y-5" data-testid="router-report">
      {error && <p className="rounded-lg bg-tint px-4 py-2.5 text-sm text-ink">{error}</p>}

      {/* period */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Records for this router start <span className="font-semibold text-ink">{new Date(firstMs).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })}</span>.
        </p>
        <div className="flex flex-wrap items-center gap-2" data-testid="report-period">
          <select value={choice} onChange={(e) => { setChoice(e.target.value as Choice); setSalesShown(PAGE); setEventsShown(PAGE); }} aria-label="Period" className={selectClass}>
            {CHOICES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {choice === "custom" && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <input type="date" value={fromDay} max={toDay} onChange={(e) => setFromDay(e.target.value)} aria-label="From" className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink" />
              to
              <input type="date" value={toDay} min={fromDay} max={isoDay(nowMs)} onChange={(e) => setToDay(e.target.value)} aria-label="To" className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink" />
            </span>
          )}
        </div>
      </div>

      {/* summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="report-tiles">
        <Tile icon={<Banknote size={13} />} label={`Money in · ${periodName}`} value={money(revenue)} sub={`All time: ${money(allRevenue)}`} />
        <Tile icon={<Receipt size={13} />} label="Vouchers sold" value={String(sold)} sub={`${onlineCount} online${freeCount ? ` · ${freeCount} given free` : ""} · all time ${sales.filter((s) => !s.free).length}`} />
        <Tile icon={<Database size={13} />} label="Data used" value={fmtBytes(data_.total)} sub={`↓ ${fmtBytes(data_.down)} ↑ ${fmtBytes(data_.up)} · all time ${fmtBytes(allData)}`} />
        <Tile icon={<LogIn size={13} />} label="Customer logins" value={String(data_.starts)} sub={sold ? `Average sale ${money(revenue / Math.max(1, sold))}` : "No sales in this period"} />
      </div>

      {/* charts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <article className={card}>
          <h3 className="text-base font-bold text-ink">Money in</h3>
          <p className="mb-3 text-xs text-faint">{periodName}, in your local time</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moneySeries} margin={{ left: 0, right: 8, top: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} interval="preserveStartEnd" minTickGap={14} />
                <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} width={56} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => [money(Number(v)), "Money in"]} cursor={{ fill: "var(--hp-soft)" }} />
                <Bar dataKey="amount" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className={card}>
          <h3 className="text-base font-bold text-ink">Data used</h3>
          <p className="mb-3 text-xs text-faint">{periodName}, download and upload together</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dataSeries} margin={{ left: 0, right: 8, top: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} interval="preserveStartEnd" minTickGap={14} />
                <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} tickFormatter={(v: number) => fmtBytes(v)} width={64} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => [fmtBytes(Number(v)), "Data used"]} cursor={{ fill: "var(--hp-soft)" }} />
                <Bar dataKey="used" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* month by month */}
      <article className={card} data-testid="report-months">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">Month by month</h3>
            <p className="text-xs text-faint">From the first month to this one. Data older than 400 days is not kept.</p>
          </div>
          <button
            type="button"
            onClick={() => downloadCsv(`router-${routerIp}-months.csv`, [["Month", "Money in", "Vouchers sold", "Given free", "Data used (bytes)", "Logins"], ...months.map(([k, r]) => [monthLabel(k), r.revenue.toFixed(2), r.sold, r.free, r.data, r.logins])])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft"
          >
            <Download size={13} /> Download
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="text-xs text-muted">
                {["Month", "Money in", "Vouchers sold", "Data used", "Logins"].map((h, i) => (
                  <th key={h} className={`px-3 py-2 font-semibold ${i ? "text-right" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map(([k, r]) => (
                <tr key={k} className="border-t border-line-soft">
                  <td className="px-3 py-2.5 font-semibold text-ink">{monthLabel(k)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-ink">{money(r.revenue)}</td>
                  <td className="px-3 py-2.5 text-right text-ink-2">{r.sold}{r.free ? <span className="text-xs text-faint"> +{r.free} free</span> : null}</td>
                  <td className="px-3 py-2.5 text-right text-ink-2">{fmtBytes(r.data)}</td>
                  <td className="px-3 py-2.5 text-right text-ink-2">{r.logins}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-soft">
                <td className="px-3 py-2.5 font-black text-ink">Total</td>
                <td className="px-3 py-2.5 text-right font-black text-ink">{money(months.reduce((n, [, r]) => n + r.revenue, 0))}</td>
                <td className="px-3 py-2.5 text-right font-bold text-ink">{months.reduce((n, [, r]) => n + r.sold, 0)}</td>
                <td className="px-3 py-2.5 text-right font-bold text-ink">{fmtBytes(months.reduce((n, [, r]) => n + r.data, 0))}</td>
                <td className="px-3 py-2.5 text-right font-bold text-ink">{months.reduce((n, [, r]) => n + r.logins, 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>

      {/* every sale */}
      <article className={card} data-testid="report-sales">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">Every sale · {periodName}</h3>
            <p className="text-xs text-faint">Online payments on this router&apos;s login page, and vouchers first used on this router.</p>
          </div>
          {periodSales.length > 0 && (
            <button
              type="button"
              onClick={() => downloadCsv(`router-${routerIp}-sales.csv`, [["Date", "Package", "How", "By", "Voucher", "Amount"], ...periodSales.map((s) => [when(s.at), s.packageName, s.free ? "Free" : s.how === "online" ? "Online payment" : "Voucher", s.by, s.code, s.amount.toFixed(2)])])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft"
            >
              <Download size={13} /> Download
            </button>
          )}
        </div>
        {periodSales.length === 0 ? (
          <p className="text-sm text-faint">No sales on this router in this period.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="text-xs text-muted">
                    {["Date", "Package", "How", "By", "Voucher", "Amount"].map((h) => (
                      <th key={h} className={`px-3 py-2 font-semibold ${h === "Amount" ? "text-right" : ""}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {periodSales.slice(0, salesShown).map((s, i) => (
                    <tr key={`${s.code}-${s.at}-${i}`} className="border-t border-line-soft">
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">{when(s.at)}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink">{s.packageName}</td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-ink-2">{s.free ? "Free" : s.how === "online" ? "Online payment" : "Voucher"}</span>
                      </td>
                      <td className="px-3 py-2.5 text-ink-2">{s.by || "—"}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted">{s.code || "—"}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-ink">{money(s.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {periodSales.length > salesShown && (
              <button type="button" onClick={() => setSalesShown((n) => n + PAGE * 4)} className="mt-3 text-sm font-semibold text-ink underline">
                Show more ({periodSales.length - salesShown} left)
              </button>
            )}
          </>
        )}
      </article>

      {/* activity */}
      <article className={card} data-testid="report-activity">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">Activity · {periodName}</h3>
            <p className="text-xs text-faint">Sales, customer logins and what happened to the router, newest first.</p>
          </div>
          <div className="flex gap-1 rounded-lg bg-soft p-1">
            {([["all", "All"], ["sale", "Sales"], ["login", "Logins"], ["router", "Router"]] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => { setEventKind(id); setEventsShown(PAGE); }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${eventKind === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {events.length === 0 ? (
          <p className="text-sm text-faint">Nothing in this period.</p>
        ) : (
          <>
            <ul className="divide-y divide-line-soft">
              {events.slice(0, eventsShown).map((e, i) => (
                <li key={`${e.at}-${i}`} className="flex items-start gap-3 py-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-soft text-ink-2">
                    {e.kind === "sale" ? <Banknote size={14} /> : e.kind === "login" ? <LogIn size={14} /> : <RouterIcon size={14} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">{e.text}</p>
                    <p className="text-xs text-faint">{when(e.at)}</p>
                  </div>
                </li>
              ))}
            </ul>
            {events.length > eventsShown && (
              <button type="button" onClick={() => setEventsShown((n) => n + PAGE * 4)} className="mt-3 text-sm font-semibold text-ink underline">
                Show more ({events.length - eventsShown} left)
              </button>
            )}
          </>
        )}
      </article>
    </div>
  );
}
