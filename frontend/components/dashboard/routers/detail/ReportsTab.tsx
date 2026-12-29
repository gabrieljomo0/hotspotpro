"use client";

// This router's Reports tab, laid out as a business report for a chosen period:
//  1. Summary: the key figures, each compared with the period before, and a plain-language reading
//  2. Where the money came from: by sales channel and by package
//  3. Agents: who sells on this router, what they sold, commission, stock left, and their activity
//  4. Voucher batches: each batch made for or sold on this router, sold / used / unused / sell-through
//  5. Trend and period breakdown (day by day, or month by month for long periods), from the first record
//  6. Every transaction, and 7. the activity log (sales, agents, logins, router events)
// Sales and events come from /api/routers/report; data used from the Data Usage feed; agents, their stock
// and their batches from the dashboard.

import { sellerOf } from "@/components/dashboard/revenue/sales";
import { batchHolder } from "@/components/dashboard/agents/agentOwns";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Link from "next/link";
import { ChevronDown, ChevronRight, Download, ExternalLink } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { agentsAssignedToRouter } from "@/components/dashboard/agents/routerAgents";
import { agentTitleOf } from "@/components/dashboard/shared/types";
import { money, sym } from "@/components/dashboard/shared/currency";
import { useRouterUsage } from "./useRouterUsage";
import { useRouterReport } from "./useRouterReport";
import { reportPdf, savePdf, saveTable } from "@/lib/pdf";
import { PeriodPicker, newPeriod, selBounds, selLabel, type PeriodSel } from "./PeriodPicker";
import { fmtBytes, rangeSeries, totalsBetween, withOlderDays, type Hour } from "./routerUsageMath";

type Sale = { at: string; amount: number; currency: string; packageName: string; how: "online" | "voucher"; code: string; by: string; agentId: string; free: boolean };
type Event = { at: string; kind: "sale" | "login" | "router"; text: string };
type Report = { routerName: string; currency: string; sales: Sale[]; events: Event[]; since: string | null };
export type { Sale, Event, Report };

type Channel = "Online payments" | "Agents" | "Office / owner" | "Free / giveaway";
const CHANNELS: Channel[] = ["Online payments", "Agents", "Office / owner", "Free / giveaway"];

const DAY = 86400000;
const PAGE = 25;
const section = "rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] print:break-inside-avoid print:shadow-none";
const th = "px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted";
const td = "px-3 py-2.5";
const smallBtn = "inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft print:hidden";

const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dateLong = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const hourMsOf = (h: string) => Date.parse(`${h}:00:00Z`);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const sum = (list: Sale[]) => list.reduce((n, s) => n + s.amount, 0);
const paid = (list: Sale[]) => list.filter((s) => !s.free);
const between = (list: Sale[], from: number, to: number) => list.filter((s) => { const t = Date.parse(s.at); return t >= from && t < to; });

function SectionHead({ n, title, sub, action }: { n: number; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line px-5 py-4">
      <div>
        <h3 className="text-base font-black text-ink"><span className="mr-2 text-muted">{n}.</span>{title}</h3>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** ▲ 12% / ▼ 4% against the previous period (nothing when there is no previous period). */
function Change({ now, before }: { now: number; before: number | null }) {
  if (before === null) return null;
  if (before === 0 && now === 0) return <span className="text-[11px] text-faint">no change</span>;
  if (before === 0) return <span className="text-[11px] font-semibold" style={{ color: "#15803d" }}>new this period</span>;
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return <span className="text-[11px] text-faint">no change</span>;
  return (
    <span className="text-[11px] font-semibold" style={{ color: p > 0 ? "#15803d" : "#b91c1c" }}>
      {p > 0 ? "▲" : "▼"} {Math.abs(p)}% <span className="font-normal text-faint">vs previous</span>
    </span>
  );
}

function Kpi({ label, value, now, before, note }: { label: string; value: string; now: number; before: number | null; note?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-black text-ink">{value}</p>
      <div className="mt-0.5 flex flex-wrap gap-x-2">
        <Change now={now} before={before} />
        {note && <span className="text-[11px] text-faint">{note}</span>}
      </div>
    </div>
  );
}

/** A thin share bar inside a table cell. */
function Share({ value }: { value: number }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-soft print:hidden">
        <span className="block h-full rounded-full bg-[var(--hp-chart)]" style={{ width: `${Math.min(100, value)}%` }} />
      </span>
      <span className="w-12 text-right tabular-nums">{value}%</span>
    </div>
  );
}

export function ReportsTab({ router }: { router: RouterInfo }) {
  const routerIp = router.ip;
  const { agents, vouchers, voucherBatches, activityLog, businessLocations } = useDashboard();
  const { data } = useRouterUsage(routerIp, 30000);
  const { report, error } = useRouterReport(routerIp, 30000);

  const [period, setPeriodRaw] = useState<PeriodSel>(() => newPeriod("month"));
  const setPeriod = (next: PeriodSel) => { setPeriodRaw(next); setSalesShown(PAGE); setEventsShown(PAGE); };
  const [openAgent, setOpenAgent] = useState<string | null>(null);
  const [salesShown, setSalesShown] = useState(PAGE);
  const [search, setSearch] = useState("");
  const [eventKind, setEventKind] = useState<"all" | "sale" | "agent" | "login" | "router">("all");
  const [eventsShown, setEventsShown] = useState(PAGE);
  const [openedAt] = useState(() => Date.now());

  const nowMs = data?.now ?? openedAt;
  const hours = useMemo(() => withOlderDays(data?.hours ?? [], data?.days), [data?.hours, data?.days]);
  const sales = useMemo(() => report?.sales ?? [], [report]);
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const firstMs = useMemo(() => {
    const since = report?.since;
    const c = [since ? Date.parse(since) : NaN, hours[0] ? hourMsOf(hours[0].h) : NaN].filter((n) => Number.isFinite(n));
    return c.length ? Math.min(...c) : nowMs;
  }, [report, hours, nowMs]);

  const bounds = useMemo(() => selBounds(period, nowMs, firstMs), [period, nowMs, firstMs]);
  // The period just before, of the same length (none for "All time").
  const prev = useMemo(() => (period.id === "all" ? null : { start: bounds.start - (bounds.end - bounds.start), end: bounds.start }), [period.id, bounds]);

  const channelOf = useMemo(() => (s: Sale): Channel => {
    if (s.free) return "Free / giveaway";
    if (s.how === "online") return "Online payments";
    const agent = agentById.get(s.agentId);
    return agent && !agent.isDefault ? "Agents" : "Office / owner";
  }, [agentById]);

  const periodSales = useMemo(() => between(sales, bounds.start, bounds.end), [sales, bounds]);
  const prevSales = useMemo(() => (prev ? between(sales, prev.start, prev.end) : null), [sales, prev]);

  const revenue = sum(periodSales);
  const sold = paid(periodSales).length;
  const usage = totalsBetween(hours, bounds.start, bounds.end);
  const prevUsage = prev ? totalsBetween(hours, prev.start, prev.end) : null;
  const prevRevenue = prevSales ? sum(prevSales) : null;
  const prevSold = prevSales ? paid(prevSales).length : null;

  // Money by channel and by package.
  const byChannel = CHANNELS.map((c) => {
    const list = periodSales.filter((s) => channelOf(s) === c);
    return { channel: c, count: list.length, amount: sum(list) };
  });
  const byPackage = useMemo(() => {
    const m = new Map<string, { count: number; amount: number }>();
    for (const s of periodSales) {
      const r = m.get(s.packageName) ?? { count: 0, amount: 0 };
      r.count += 1; r.amount += s.amount;
      m.set(s.packageName, r);
    }
    return [...m.entries()].sort((a, b) => b[1].amount - a[1].amount || b[1].count - a[1].count);
  }, [periodSales]);

  // Agents: those assigned to this router plus anyone whose vouchers were used on it.
  const agentRows = useMemo(() => {
    const batchById = new Map(voucherBatches.map((b) => [b.id, b]));
    const ids = new Set(agentsAssignedToRouter(agents, routerIp).map((a) => a.id));
    for (const s of sales) if (s.agentId && agentById.has(s.agentId)) ids.add(s.agentId);
    return [...ids].flatMap((id) => {
      const agent = agentById.get(id);
      if (!agent) return [];
      const mine = periodSales.filter((s) => s.agentId === id);
      const paidMine = paid(mine);
      const amount = sum(paidMine);
      return [{
        agent,
        assigned: agent.isDefault || agent.routerIp === routerIp || (agent.routerIps ?? []).includes(routerIp),
        sold: paidMine.length,
        free: mine.length - paidMine.length,
        amount,
        commission: agent.isDefault ? 0 : Math.round(amount * (agent.commissionRatePercent ?? 0)) / 100,
        issued: voucherBatches.filter((b) => batchHolder(b) === id && b.createdAtMs >= bounds.start && b.createdAtMs < bounds.end).reduce((n, b) => n + b.count, 0),
        stock: vouchers.filter((v) => v.status === "Available" && sellerOf(v, batchById) === id).length,
        lastSale: sales.find((s) => s.agentId === id)?.at ?? null,
      }];
    }).sort((a, b) => b.amount - a.amount || b.sold - a.sold);
  }, [agents, agentById, sales, periodSales, voucherBatches, vouchers, bounds, routerIp]);

  // Activity of one agent: stock received, sales on this router, and dashboard entries about them.
  const agentActivity = (id: string) => {
    const agent = agentById.get(id);
    if (!agent) return [];
    const rows: { at: string; text: string }[] = [];
    for (const b of voucherBatches) {
      if (batchHolder(b) !== id || b.createdAtMs < bounds.start || b.createdAtMs >= bounds.end) continue;
      rows.push({ at: new Date(b.createdAtMs).toISOString(), text: `Received ${b.count} × ${b.packageName} vouchers${b.walletCharged ? ` (paid ${money(b.walletCharged)} from wallet)` : ""}` });
    }
    for (const s of periodSales) if (s.agentId === id) rows.push({ at: s.at, text: s.free ? `Gave ${s.packageName} free (${s.code})` : `Sold ${s.packageName} for ${money(s.amount)} (${s.code})` });
    const name = agent.name.toLowerCase();
    for (const a of activityLog) {
      const t = Date.parse(a.timestamp);
      if (a.category === "Agent" && name && a.message.toLowerCase().includes(name) && t >= bounds.start && t < bounds.end) rows.push({ at: a.timestamp, text: a.message });
    }
    return rows.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 100);
  };

  // Trend and breakdown: day by day up to 62 days, else month by month.
  const daily = bounds.end - bounds.start <= 62 * DAY + 1;
  const breakdown = useMemo(() => {
    const keyOf = (ms: number) => {
      const d = new Date(ms);
      return daily ? isoDay(ms) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    };
    const rows = new Map<string, { revenue: number; sold: number; online: number; agents: number; data: number; logins: number }>();
    const row = (k: string) => {
      let r = rows.get(k);
      if (!r) { r = { revenue: 0, sold: 0, online: 0, agents: 0, data: 0, logins: 0 }; rows.set(k, r); }
      return r;
    };
    for (let t = bounds.start; t < bounds.end; t = daily ? t + DAY : new Date(new Date(t).getFullYear(), new Date(t).getMonth() + 1, 1).getTime()) row(keyOf(t));
    for (const s of periodSales) {
      const r = row(keyOf(Date.parse(s.at)));
      r.revenue += s.amount;
      if (!s.free) r.sold += 1;
      const c = channelOf(s);
      if (c === "Online payments") r.online += s.amount;
      if (c === "Agents") r.agents += s.amount;
    }
    for (const h of hours) {
      const t = hourMsOf(h.h);
      if (t < bounds.start || t >= bounds.end) continue;
      const r = row(keyOf(t));
      r.data += h.down + h.up;
      r.logins += h.starts;
    }
    return [...rows.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  }, [periodSales, hours, bounds, daily, channelOf]);
  const labelOf = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return d ? new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  };
  const saleHours: Hour[] = useMemo(() => periodSales.map((s) => ({ h: new Date(s.at).toISOString().slice(0, 13), down: s.amount, up: 0, starts: 1 })), [periodSales]);
  const trend = useMemo(() => rangeSeries(saleHours, bounds.start, bounds.end).map((p) => ({ label: p.label, amount: Math.round(p.down * 100) / 100 })), [saleHours, bounds]);

  // Voucher batches: those made for this router, plus any batch with a voucher sold here in the period.
  const batchOfCode = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of voucherBatches) for (const c of b.codes ?? []) m.set(c.toLowerCase(), b.id);
    for (const v of vouchers) if (v.batchId) m.set(v.code.toLowerCase(), v.batchId);
    return m;
  }, [voucherBatches, vouchers]);
  const batchRows = useMemo(() => {
    const herePeriod = new Map<string, Sale[]>();
    const hereAll = new Map<string, number>();
    for (const s of sales) {
      const id = batchOfCode.get(s.code.toLowerCase());
      if (!id) continue;
      hereAll.set(id, (hereAll.get(id) ?? 0) + 1);
      const t = Date.parse(s.at);
      if (t >= bounds.start && t < bounds.end) herePeriod.set(id, [...(herePeriod.get(id) ?? []), s]);
    }
    const stock = new Map<string, { unused: number; used: number; expired: number }>();
    for (const v of vouchers) {
      if (!v.batchId) continue;
      const r = stock.get(v.batchId) ?? { unused: 0, used: 0, expired: 0 };
      if (v.status === "Available") r.unused += 1; else if (v.status === "Expired") { r.expired += 1; r.used += 1; } else r.used += 1;
      stock.set(v.batchId, r);
    }
    return voucherBatches
      .filter((b) => (b.routerIps ?? []).includes(routerIp) || herePeriod.has(b.id))
      .map((b) => {
        const list = herePeriod.get(b.id) ?? [];
        const st = stock.get(b.id) ?? { unused: 0, used: 0, expired: 0 };
        const total = b.count || st.unused + st.used;
        const here = hereAll.get(b.id) ?? 0;
        return {
          batch: b,
          agent: agentById.get(b.agentId),
          total,
          soldPeriod: paid(list).length,
          revenuePeriod: sum(list),
          here,
          elsewhere: Math.max(0, st.used - here),
          unused: st.unused,
          expired: st.expired,
          sellThrough: pct(st.used, total),
        };
      })
      .sort((a, b) => b.revenuePeriod - a.revenuePeriod || b.batch.createdAtMs - a.batch.createdAtMs);
  }, [voucherBatches, vouchers, sales, batchOfCode, agentById, bounds, routerIp]);
  const batchTotals = batchRows.reduce(
    (t, r) => ({ total: t.total + r.total, sold: t.sold + r.soldPeriod, revenue: t.revenue + r.revenuePeriod, here: t.here + r.here, elsewhere: t.elsewhere + r.elsewhere, unused: t.unused + r.unused, expired: t.expired + r.expired }),
    { total: 0, sold: 0, revenue: 0, here: 0, elsewhere: 0, unused: 0, expired: 0 },
  );

  const batchLabel = useMemo(() => {
    const byId = new Map(voucherBatches.map((b) => [b.id, b]));
    return (code: string) => {
      const b = byId.get(batchOfCode.get(code.toLowerCase()) ?? "");
      return b ? b.reference || b.id : "—";
    };
  }, [voucherBatches, batchOfCode]);

  // Plain-language reading of the period.
  const topPackage = byPackage[0];
  const best = breakdown.reduce<[string, number] | null>((b, [k, r]) => (r.revenue > (b?.[1] ?? 0) ? [k, r.revenue] : b), null);
  const agentsShare = pct(byChannel.find((c) => c.channel === "Agents")?.amount ?? 0, revenue);
  const onlineShare = pct(byChannel.find((c) => c.channel === "Online payments")?.amount ?? 0, revenue);
  const topAgent = agentRows.find((a) => a.amount > 0 && !a.agent.isDefault);
  const commissionTotal = agentRows.reduce((n, a) => n + a.commission, 0);

  const ledger = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? periodSales.filter((s) => `${s.packageName} ${s.code} ${s.by} ${batchLabel(s.code)}`.toLowerCase().includes(q)) : periodSales;
  }, [periodSales, search, batchLabel]);

  const events = useMemo(() => {
    const out: { at: string; kind: "sale" | "agent" | "login" | "router"; text: string }[] = [];
    for (const e of report?.events ?? []) {
      const t = Date.parse(e.at);
      if (t >= bounds.start && t < bounds.end) out.push(e);
    }
    const mine = new Set(agentRows.map((a) => a.agent.id));
    for (const b of voucherBatches) {
      const a = agentById.get(batchHolder(b));
      if (!a || !mine.has(a.id) || b.createdAtMs < bounds.start || b.createdAtMs >= bounds.end) continue;
      out.push({ at: new Date(b.createdAtMs).toISOString(), kind: "agent", text: `${a.name} received ${b.count} × ${b.packageName} vouchers` });
    }
    const names = agentRows.map((a) => a.agent.name.toLowerCase()).filter(Boolean);
    for (const l of activityLog) {
      const t = Date.parse(l.timestamp);
      if (l.category === "Agent" && t >= bounds.start && t < bounds.end && names.some((n) => l.message.toLowerCase().includes(n))) {
        out.push({ at: l.timestamp, kind: "agent", text: l.message });
      }
    }
    return out.filter((e) => eventKind === "all" || e.kind === eventKind).sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [report, bounds, agentRows, voucherBatches, activityLog, agentById, eventKind]);

  const siteName = businessLocations.find((l) => l.id === router.siteId)?.name;
  const periodLabel = `${dateLong(bounds.start)} – ${dateLong(Math.min(bounds.end - 1, nowMs))}`;

  // Each table as a PDF, and all of them together as the whole report.
  const tables = {
    agents: () => ({ title: "Agents on this router", rows: [["Agent", "Role", "Status", "Vouchers received", "Sold here", "Revenue", "Commission", "Unsold stock", "Last sale"], ...agentRows.map((a) => [a.agent.name, a.agent.isDefault ? "Office / owner" : agentTitleOf(a.agent), a.agent.status, a.issued, a.sold, a.amount.toFixed(2), a.commission.toFixed(2), a.stock, a.lastSale ? when(a.lastSale) : ""])] }),
    batches: () => ({ title: "Voucher batches", rows: [["Batch", "Package", "Price", "Made", "Agent", "Vouchers", "Sold in period", "Revenue in period", "Used on this router", "Used on other routers", "Unused", "Expired", "Sell-through %"], ...batchRows.map((r) => [r.batch.reference || r.batch.id, r.batch.packageName, r.batch.price, dateLong(r.batch.createdAtMs), r.agent?.name ?? "", r.total, r.soldPeriod, r.revenuePeriod.toFixed(2), r.here, r.elsewhere, r.unused, r.expired, r.sellThrough])] }),
    breakdown: () => ({ title: daily ? "Day by day" : "Month by month", rows: [[daily ? "Day" : "Month", "Revenue", "Vouchers sold", "Online", "Agents", "Data", "Logins"], ...breakdown.map(([k, r]) => [labelOf(k), r.revenue.toFixed(2), r.sold, r.online.toFixed(2), r.agents.toFixed(2), fmtBytes(r.data), r.logins])] }),
    transactions: () => ({ title: "Transactions", rows: [["Date", "Package", "Channel", "Agent / buyer", "Voucher", "Batch", "Amount"], ...ledger.map((s) => [when(s.at), s.packageName, channelOf(s), s.by, s.code, batchLabel(s.code), s.amount.toFixed(2)])] }),
  };
  const pdfSub = `${periodLabel} · Amounts in ${sym()}`;
  const one = (which: keyof typeof tables) => {
    const t = tables[which]();
    saveTable(`router-${routerIp}-${which}`, `${t.title} · ${router.name}`, t.rows, pdfSub);
  };
  const whole = () => savePdf(
    reportPdf(`Router report · ${router.name}`, [siteName, pdfSub].filter(Boolean).join(" · "), [
      { rows: [["Summary", ""], ["Revenue", revenue.toFixed(2)], ["Vouchers sold", sold], ["Average sale", (sold ? revenue / sold : 0).toFixed(2)], ["Agent commission", commissionTotal.toFixed(2)], ["Data delivered", fmtBytes(usage.total)], ["Customer logins", usage.starts]] },
      { title: "Where the money came from", rows: [["Sales channel", "Sales", "Revenue", "Share"], ...byChannel.map((c) => [c.channel, c.count, c.amount.toFixed(2), `${pct(c.amount, revenue)}%`]), ["Total", periodSales.length, revenue.toFixed(2), ""]], total: true },
      { title: "Packages", rows: [["Package", "Sold", "Revenue", "Share"], ...byPackage.map(([name, r]) => [name, r.count, r.amount.toFixed(2), `${pct(r.amount, revenue)}%`])] },
      tables.agents(), tables.batches(), tables.breakdown(), tables.transactions(),
      { title: "Activity", rows: [["When", "What happened"], ...events.map((e) => [when(e.at), e.text])] },
    ]),
    `router-${routerIp}-report`,
  );

  if (!report && !data) {
    return <div className={`${section} p-5`}><p className="text-sm text-muted">{error ?? "Preparing this router's report…"}</p></div>;
  }

  return (
    <div className="space-y-5" data-testid="router-report">
      {error && <p className="rounded-lg bg-tint px-4 py-2.5 text-sm text-ink print:hidden">{error}</p>}

      {/* report header */}
      <header className={`${section} p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Router performance report</p>
            <h2 className="mt-1 text-2xl font-black text-ink">{router.name}</h2>
            <p className="mt-0.5 text-sm text-muted">{[siteName, router.ip].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-wrap items-start gap-2 print:hidden">
            <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} allowAll testId="report-period" />
            <button type="button" onClick={whole} className={smallBtn} data-testid="router-report-pdf"><Download size={13} /> Download PDF</button>
          </div>
        </div>
        <dl className="mt-4 grid gap-3 border-t border-line pt-4 text-sm sm:grid-cols-3">
          <div><dt className="text-[11px] font-bold uppercase tracking-wide text-muted">Reporting period</dt><dd className="font-semibold text-ink">{selLabel(period, nowMs)}{period.id === "custom" || period.id === "all" ? null : period.id !== "day" ? <span className="block text-xs font-normal text-muted">{periodLabel}</span> : null}</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wide text-muted">Compared with</dt><dd className="font-semibold text-ink">{prev ? `${dateLong(prev.start)} – ${dateLong(prev.end - 1)}` : "—"}</dd></div>
          <div><dt className="text-[11px] font-bold uppercase tracking-wide text-muted">Records since</dt><dd className="font-semibold text-ink">{dateLong(firstMs)}</dd></div>
        </dl>
      </header>

      {/* 1. summary */}
      <section className={section} data-testid="report-summary">
        <SectionHead n={1} title="Summary" />
        <div className="grid border-b border-line sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-line">
          <Kpi label="Revenue" value={money(revenue)} now={revenue} before={prevRevenue} />
          <Kpi label="Vouchers sold" value={String(sold)} now={sold} before={prevSold} note={periodSales.length - sold ? `+${periodSales.length - sold} free` : undefined} />
          <Kpi label="Average sale" value={money(sold ? revenue / sold : 0)} now={sold ? revenue / sold : 0} before={prevSold === null ? null : prevSold ? (prevRevenue ?? 0) / prevSold : 0} />
          <Kpi label="Agent commission" value={money(commissionTotal)} now={commissionTotal} before={null} note="on agent sales" />
          <Kpi label="Data delivered" value={fmtBytes(usage.total)} now={usage.total} before={prevUsage?.total ?? null} />
          <Kpi label="Customer logins" value={String(usage.starts)} now={usage.starts} before={prevUsage?.starts ?? null} />
        </div>
        <div className="px-5 py-4 text-sm leading-relaxed text-ink-2" data-testid="report-reading">
          {revenue === 0 && sold === 0 ? (
            <p>No sales were recorded on this router in this period{usage.starts ? `, but customers logged in ${usage.starts} times and used ${fmtBytes(usage.total)}` : ""}.</p>
          ) : (
            <p>
              This router earned <strong className="text-ink">{money(revenue)}</strong> from <strong className="text-ink">{sold}</strong> voucher{sold === 1 ? "" : "s"}.
              {" "}Online payments brought in <strong className="text-ink">{onlineShare}%</strong> and agents <strong className="text-ink">{agentsShare}%</strong>.
              {topPackage && <> The best-selling package was <strong className="text-ink">{topPackage[0]}</strong> ({topPackage[1].count} sold, {money(topPackage[1].amount)}).</>}
              {topAgent && <> The top agent was <strong className="text-ink">{topAgent.agent.name}</strong> with {money(topAgent.amount)}.</>}
              {best && best[1] > 0 && <> The best {daily ? "day" : "month"} was <strong className="text-ink">{labelOf(best[0])}</strong> ({money(best[1])}).</>}
            </p>
          )}
        </div>
      </section>

      {/* 2. where the money came from */}
      <section className={section} data-testid="report-channels">
        <SectionHead n={2} title="Where the money came from" sub="Online payments on this router's login page, and vouchers first used on this router." />
        <div className="grid lg:grid-cols-2 lg:divide-x lg:divide-line">
          <div className="overflow-x-auto p-2">
            <table className="w-full text-sm">
              <thead><tr><th className={`${th} text-left`}>Sales channel</th><th className={`${th} text-right`}>Sales</th><th className={`${th} text-right`}>Revenue</th><th className={`${th} text-right`}>Share</th></tr></thead>
              <tbody>
                {byChannel.map((c) => (
                  <tr key={c.channel} className="border-t border-line-soft">
                    <td className={`${td} font-semibold text-ink`}>{c.channel}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{c.count}</td>
                    <td className={`${td} text-right font-semibold tabular-nums text-ink`}>{money(c.amount)}</td>
                    <td className={`${td} text-right text-ink-2`}><Share value={pct(c.amount, revenue)} /></td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line"><td className={`${td} font-black text-ink`}>Total</td><td className={`${td} text-right font-bold tabular-nums`}>{periodSales.length}</td><td className={`${td} text-right font-black tabular-nums text-ink`}>{money(revenue)}</td><td className={td} /></tr>
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto p-2">
            <table className="w-full text-sm">
              <thead><tr><th className={`${th} text-left`}>Package</th><th className={`${th} text-right`}>Sold</th><th className={`${th} text-right`}>Revenue</th><th className={`${th} text-right`}>Share</th></tr></thead>
              <tbody>
                {byPackage.length === 0 && <tr><td colSpan={4} className={`${td} text-faint`}>No sales in this period.</td></tr>}
                {byPackage.map(([name, r]) => (
                  <tr key={name} className="border-t border-line-soft">
                    <td className={`${td} font-semibold text-ink`}>{name}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{r.count}</td>
                    <td className={`${td} text-right font-semibold tabular-nums text-ink`}>{money(r.amount)}</td>
                    <td className={`${td} text-right text-ink-2`}><Share value={pct(r.amount, revenue)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. agents */}
      <section className={section} data-testid="report-agents">
        <SectionHead
          n={3}
          title="Agents on this router"
          sub="Agents assigned to this router and anyone whose vouchers were used on it. Click an agent to see their activity."
          action={agentRows.length > 0 && (
            <button type="button" className={smallBtn} onClick={() => one("agents")}>
              <Download size={13} /> PDF
            </button>
          )}
        />
        {agentRows.length === 0 ? (
          <p className="px-5 py-4 text-sm text-faint">No agents are assigned to this router, and no agent vouchers were used on it.</p>
        ) : (
          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr>
                  {["Agent", "Status", "Received", "Sold here", "Revenue", "Share", "Commission", "Unsold stock", "Last sale"].map((h, i) => (
                    <th key={h} className={`${th} ${i > 1 ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {agentRows.map((a) => {
                  const open = openAgent === a.agent.id;
                  const rows = open ? agentActivity(a.agent.id) : [];
                  return (
                    <Fragment key={a.agent.id}>
                      <tr className="cursor-pointer border-t border-line-soft hover:bg-soft-2" onClick={() => setOpenAgent(open ? null : a.agent.id)} data-testid="report-agent-row">
                        <td className={td}>
                          <span className="flex items-center gap-2">
                            {open ? <ChevronDown size={14} className="text-muted" /> : <ChevronRight size={14} className="text-muted" />}
                            <span>
                              <span className="block font-semibold text-ink">{a.agent.name}</span>
                              <span className="block text-[11px] text-muted">
                                {a.agent.isDefault ? "Office / owner" : agentTitleOf(a.agent)}
                                {!a.agent.isDefault && a.agent.commissionRatePercent ? ` · ${a.agent.commissionRatePercent}% commission` : ""}
                                {!a.assigned ? " · not assigned here" : ""}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className={td}><span className="rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-ink-2">{a.agent.status}</span></td>
                        <td className={`${td} text-right tabular-nums text-ink-2`}>{a.issued}</td>
                        <td className={`${td} text-right tabular-nums text-ink`}>{a.sold}{a.free ? <span className="text-[11px] text-faint"> +{a.free} free</span> : null}</td>
                        <td className={`${td} text-right font-semibold tabular-nums text-ink`}>{money(a.amount)}</td>
                        <td className={`${td} text-right text-ink-2`}><Share value={pct(a.amount, revenue)} /></td>
                        <td className={`${td} text-right tabular-nums text-ink-2`}>{money(a.commission)}</td>
                        <td className={`${td} text-right tabular-nums text-ink-2`}>{a.stock}</td>
                        <td className={`${td} whitespace-nowrap text-right text-xs text-muted`}>{a.lastSale ? when(a.lastSale) : "—"}</td>
                      </tr>
                      {open && (
                        <tr className="bg-soft-2">
                          <td colSpan={9} className="px-10 py-3">
                            {rows.length === 0 ? (
                              <p className="text-xs text-faint">No activity for {a.agent.name} in this period.</p>
                            ) : (
                              <ul className="space-y-1.5" data-testid="report-agent-activity">
                                {rows.map((r, i) => (
                                  <li key={i} className="flex gap-3 text-xs">
                                    <span className="w-40 shrink-0 text-muted">{when(r.at)}</span>
                                    <span className="text-ink">{r.text}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                <tr className="border-t-2 border-line">
                  <td className={`${td} font-black text-ink`} colSpan={2}>Total</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{agentRows.reduce((n, a) => n + a.issued, 0)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{agentRows.reduce((n, a) => n + a.sold, 0)}</td>
                  <td className={`${td} text-right font-black tabular-nums text-ink`}>{money(agentRows.reduce((n, a) => n + a.amount, 0))}</td>
                  <td className={td} />
                  <td className={`${td} text-right font-bold tabular-nums`}>{money(commissionTotal)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{agentRows.reduce((n, a) => n + a.stock, 0)}</td>
                  <td className={td} />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. voucher batches */}
      <section className={section} data-testid="report-batches">
        <SectionHead
          n={4}
          title="Voucher batches"
          sub="Batches made for this router, and any batch with vouchers sold here in this period. “Sold” and “Revenue” are for the period; the rest is the batch to date."
          action={batchRows.length > 0 && (
            <button type="button" className={smallBtn} onClick={() => one("batches")}>
              <Download size={13} /> PDF
            </button>
          )}
        />
        {batchRows.length === 0 ? (
          <p className="px-5 py-4 text-sm text-faint">No voucher batches were made for this router, and none of its sales in this period came from a batch.</p>
        ) : (
          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr>
                  {["Batch", "Agent", "Vouchers", "Sold", "Revenue", "Used here", "Used elsewhere", "Unused", "Expired", "Sell-through"].map((h, i) => (
                    <th key={h} className={`${th} ${i > 1 ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {batchRows.map((r) => (
                  <tr key={r.batch.id} className="border-t border-line-soft" data-testid="report-batch-row">
                    <td className={td}>
                      <Link href={`/dashboards/vouchers/batch/${encodeURIComponent(r.batch.id)}`} className="group inline-flex items-start gap-1.5">
                        <span>
                          <span className="block font-semibold text-ink group-hover:underline">{r.batch.reference || r.batch.id}</span>
                          <span className="block text-[11px] text-muted">{r.batch.packageName} · {r.batch.price} · made {dateLong(r.batch.createdAtMs)}{r.batch.isGiveaway ? " · giveaway" : ""}</span>
                        </span>
                        <ExternalLink size={12} className="mt-1 text-muted print:hidden" />
                      </Link>
                    </td>
                    <td className={`${td} text-ink-2`}>{r.agent ? (r.agent.isDefault ? "Office / owner" : r.agent.name) : "—"}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{r.total}</td>
                    <td className={`${td} text-right tabular-nums text-ink`}>{r.soldPeriod}</td>
                    <td className={`${td} text-right font-semibold tabular-nums text-ink`}>{money(r.revenuePeriod)}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{r.here}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{r.elsewhere}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{r.unused}</td>
                    <td className={`${td} text-right tabular-nums text-ink-2`}>{r.expired}</td>
                    <td className={`${td} text-right text-ink-2`}><Share value={r.sellThrough} /></td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line">
                  <td className={`${td} font-black text-ink`} colSpan={2}>Total · {batchRows.length} batch{batchRows.length === 1 ? "" : "es"}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{batchTotals.total}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{batchTotals.sold}</td>
                  <td className={`${td} text-right font-black tabular-nums text-ink`}>{money(batchTotals.revenue)}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{batchTotals.here}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{batchTotals.elsewhere}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{batchTotals.unused}</td>
                  <td className={`${td} text-right font-bold tabular-nums`}>{batchTotals.expired}</td>
                  <td className={`${td} text-right text-ink-2`}><Share value={pct(batchTotals.total - batchTotals.unused, batchTotals.total)} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. trend and breakdown */}
      <section className={section} data-testid="report-breakdown">
        <SectionHead
          n={5}
          title={daily ? "Day by day" : "Month by month"}
          sub="Revenue across the period, then each day or month. Customer logins = how many times customers signed in to the WiFi on this router (one per session, so one customer can count more than once)."
          action={
            <button type="button" className={smallBtn} onClick={() => one("breakdown")}>
              <Download size={13} /> PDF
            </button>
          }
        />
        <div className="h-[200px] px-3 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ left: 0, right: 8, top: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--hp-line)" strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--hp-muted)" }} interval="preserveStartEnd" minTickGap={14} />
              <YAxis tick={{ fontSize: 10, fill: "var(--hp-muted)" }} width={56} />
              <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid var(--hp-line)", fontSize: 12 }} formatter={(v) => [money(Number(v)), "Revenue"]} cursor={{ fill: "var(--hp-soft)" }} />
              <Bar dataKey="amount" fill="var(--hp-chart)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="max-h-[420px] overflow-auto p-2">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="sticky top-0 bg-surface">
              <tr>
                {[daily ? "Day" : "Month", "Revenue", "Sold", "Online sales", "Agent sales", "Data used", "Customer logins"].map((h, i) => (
                  <th key={h} title={h === "Customer logins" ? "How many times customers signed in to the WiFi on this router (one per session; the same customer can log in several times)" : undefined} className={`${th} ${i ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {breakdown.map(([k, r]) => (
                <tr key={k} className={`border-t border-line-soft ${r.revenue === 0 && r.logins === 0 ? "text-faint" : "text-ink-2"}`}>
                  <td className={`${td} font-semibold`}>{labelOf(k)}</td>
                  <td className={`${td} text-right font-semibold tabular-nums`}>{money(r.revenue)}</td>
                  <td className={`${td} text-right tabular-nums`}>{r.sold}</td>
                  <td className={`${td} text-right tabular-nums`}>{money(r.online)}</td>
                  <td className={`${td} text-right tabular-nums`}>{money(r.agents)}</td>
                  <td className={`${td} text-right tabular-nums`}>{fmtBytes(r.data)}</td>
                  <td className={`${td} text-right tabular-nums`}>{r.logins}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. transactions */}
      <section className={section} data-testid="report-sales">
        <SectionHead
          n={6}
          title="Transactions"
          sub={`${ledger.length} in this period, newest first.`}
          action={
            <div className="flex items-center gap-2 print:hidden">
              <input value={search} onChange={(e) => { setSearch(e.target.value); setSalesShown(PAGE); }} placeholder="Search package, voucher, agent, batch…" className="h-8 w-56 rounded-lg border border-line-strong bg-surface px-3 text-xs text-ink" />
              {ledger.length > 0 && (
                <button type="button" className={smallBtn} onClick={() => one("transactions")}>
                  <Download size={13} /> PDF
                </button>
              )}
            </div>
          }
        />
        {ledger.length === 0 ? (
          <p className="px-5 py-4 text-sm text-faint">No transactions.</p>
        ) : (
          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[680px] text-sm">
              <thead><tr>{["Date", "Package", "Channel", "Agent / buyer", "Voucher", "Batch", "Amount"].map((h) => <th key={h} className={`${th} ${h === "Amount" ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody>
                {ledger.slice(0, salesShown).map((s, i) => (
                  <tr key={`${s.code}-${s.at}-${i}`} className="border-t border-line-soft">
                    <td className={`${td} whitespace-nowrap text-ink-2`}>{when(s.at)}</td>
                    <td className={`${td} font-semibold text-ink`}>{s.packageName}</td>
                    <td className={`${td} text-ink-2`}>{channelOf(s)}</td>
                    <td className={`${td} text-ink-2`}>{s.by || "—"}</td>
                    <td className={`${td} font-mono text-xs text-muted`}>{s.code || "—"}</td>
                    <td className={`${td} text-xs text-muted`}>{batchLabel(s.code)}</td>
                    <td className={`${td} text-right font-semibold tabular-nums text-ink`}>{money(s.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ledger.length > salesShown && (
              <button type="button" onClick={() => setSalesShown((n) => n + PAGE * 4)} className="m-3 text-sm font-semibold text-ink underline print:hidden">Show more ({ledger.length - salesShown} more)</button>
            )}
          </div>
        )}
      </section>

      {/* 6. activity */}
      <section className={section} data-testid="report-activity">
        <SectionHead
          n={7}
          title="Activity log"
          sub="Sales, agent activity, customer logins and router events, newest first."
          action={
            <div className="flex gap-1 rounded-lg bg-soft p-1 print:hidden">
              {([["all", "All"], ["sale", "Sales"], ["agent", "Agents"], ["login", "Logins"], ["router", "Router"]] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => { setEventKind(id); setEventsShown(PAGE); }} className={`rounded-md px-3 py-1 text-xs font-semibold ${eventKind === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                  {label}
                </button>
              ))}
            </div>
          }
        />
        {events.length === 0 ? (
          <p className="px-5 py-4 text-sm text-faint">Nothing recorded in this period.</p>
        ) : (
          <div className="p-2">
            <table className="w-full text-sm">
              <tbody>
                {events.slice(0, eventsShown).map((e, i) => (
                  <tr key={`${e.at}-${i}`} className="border-t border-line-soft first:border-t-0">
                    <td className={`${td} w-44 whitespace-nowrap text-xs text-muted`}>{when(e.at)}</td>
                    <td className={`${td} w-20`}><span className="rounded-full bg-soft px-2 py-0.5 text-[11px] font-semibold capitalize text-ink-2">{e.kind}</span></td>
                    <td className={`${td} text-ink`}>{e.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {events.length > eventsShown && (
              <button type="button" onClick={() => setEventsShown((n) => n + PAGE * 4)} className="m-3 text-sm font-semibold text-ink underline print:hidden">Show more ({events.length - eventsShown} more)</button>
            )}
          </div>
        )}
      </section>

      <p className="pb-2 text-center text-[11px] text-faint">
        Report generated {when(new Date(nowMs).toISOString())}. Revenue counts online payments on this router&apos;s login page and vouchers first used on this router. Data older than 400 days is not kept.
      </p>
    </div>
  );
}
