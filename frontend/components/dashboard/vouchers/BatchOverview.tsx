"use client";

// The top of a batch page (admin and agent): its name on one small line, one row of figures that also
// filters the list below, and the sales details behind a click. Every figure is shown once.

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { dataText } from "@/lib/dataSize";
import { useDashboard } from "../context/DashboardContext";
import { money } from "../shared/currency";
import type { Voucher, VoucherBatch } from "../shared/types";
import { computeBatchSales, computeOverallSales, timeAgoLabel } from "./batchSales";
import { isUsedUp, VOUCHER_COLOR } from "./usedUp";

export type BatchGroup = "all" | "available" | "used" | "finished";
export const batchGroupOf = (v: Voucher): BatchGroup => (v.status === "Available" ? "available" : isUsedUp(v) ? "finished" : "used");

export function BatchHeader({ batch, backHref, details, children }: { batch: VoucherBatch; backHref: string; details: (string | false | undefined)[]; children: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-3" data-testid="batch-header">
      <Link href={backHref} aria-label="Back to vouchers" title="Back to vouchers" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-soft"><ArrowLeft size={18} /></Link>
      <div className="min-w-0 flex-1 basis-56">
        <h1 className="break-words text-2xl font-bold leading-tight text-ink">
          {!/^batch/i.test(batch.reference ?? "") && <span className="font-semibold text-muted">Batch </span>}{batch.reference}
          {batch.isGiveaway && <span className="ml-2 text-xs font-bold text-muted">Giveaway</span>}
        </h1>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-ink-2">{details.filter(Boolean).map((d) => <span key={String(d)}>{d}</span>)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}

type Interval = { from: number; to: number | null };

/** How long the phones on these vouchers were online, from the server's log. */
function useOnlineTime(codes: string[]) {
  const [ms, setMs] = useState<number | null>(null);
  const key = codes.join();
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const body = await fetch("/api/state/voucherPresence", { credentials: "same-origin", cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { value?: Record<string, Interval[]> } | null;
      if (!alive || !body) return;
      const now = Date.now();
      setMs(key.split(",").reduce((n, code) => n + (body.value?.[code.toUpperCase()] ?? []).reduce((m, i) => m + Math.max(0, (i.to ?? now) - i.from), 0), 0));
    };
    void load();
    const timer = window.setInterval(() => void load(), 20_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [key]);
  return ms;
}

function lengthText(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60);
  return m < 60 ? `${m} min` : h < 48 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`;
}

export function BatchFigures({ batch, vouchers, filter, onFilter }: { batch: VoucherBatch; vouchers: Voucher[]; filter: BatchGroup; onFilter: (group: BatchGroup) => void }) {
  const { onlineCodes } = useDashboard();
  const s = useMemo(() => computeBatchSales(batch, vouchers), [batch, vouchers]);
  const onlineMs = useOnlineTime(vouchers.filter((v) => v.activatedAtMs).map((v) => v.code));
  const count = (g: BatchGroup) => vouchers.filter((v) => batchGroupOf(v) === g).length;
  const blocked = vouchers.filter((v) => v.status === "Available" && v.hold).length;
  const online = vouchers.filter((v) => onlineCodes.has(v.code.toUpperCase())).length;
  const data = vouchers.reduce((n, v) => n + (v.bytesUsed ?? 0), 0);
  const groups: { id: BatchGroup; label: string; value: number; note?: string; color?: string }[] = [
    { id: "all", label: "All vouchers", value: vouchers.length },
    { id: "available", label: "Available", value: count("available"), color: VOUCHER_COLOR.available, note: blocked ? `${blocked} blocked` : undefined },
    { id: "used", label: "Used", value: count("used"), color: VOUCHER_COLOR.used, note: online ? `${online} online now` : undefined },
    { id: "finished", label: "Finished", value: count("finished"), color: VOUCHER_COLOR.finished },
  ];
  const facts = [
    { id: "batch-revenue", label: "Revenue", value: money(s.revenue), note: s.unsoldValue > 0 ? `${money(s.unsoldValue)} still to sell` : undefined },
    { id: "batch-data", label: "Data used", value: dataText(data), note: onlineMs ? `${lengthText(onlineMs)} online` : undefined },
  ];
  const box = "flex flex-col items-start rounded-2xl border bg-surface p-4 text-left";
  const share = (n: number) => (vouchers.length ? (n / vouchers.length) * 100 : 0);
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="batch-figures">
      {groups.map((g) => (
        <button key={g.id} type="button" aria-pressed={filter === g.id} data-testid={`batch-filter-${g.id}`} onClick={() => onFilter(g.id)} className={`${box} ${filter === g.id ? "border-focus bg-tint ring-1 ring-focus" : "border-line hover:bg-soft"}`}>
          <span className="text-sm font-semibold text-ink-2">{g.label}</span>
          <span className="mt-1 text-3xl font-bold leading-none text-ink">{g.value}</span>
          <span className="mt-1.5 min-h-4 text-xs text-muted">{g.note}</span>
          <span aria-hidden="true" className="mt-auto block h-1.5 w-full overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full" style={{ width: `${share(g.value)}%`, background: g.color ?? "var(--hp-ink-2)" }} /></span>
        </button>
      ))}
      {facts.map((f) => (
        <div key={f.id} className={`${box} border-line`} data-testid={f.id}>
          <span className="text-sm font-semibold text-ink-2">{f.label}</span>
          <span className="mt-1.5 break-words text-xl font-bold leading-tight text-ink">{f.value}</span>
          {f.note && <span className="mt-1.5 text-xs text-muted">{f.note}</span>}
        </div>
      ))}
    </div>
  );
}

/** How they were sold and the last 7 days. Closed until someone wants it. */
export function BatchSalesDetails({ batch, compare = false }: { batch: VoucherBatch; /** Also the share of all sales (the owner only). */ compare?: boolean }) {
  const { vouchers, voucherBatches, packages } = useDashboard();
  const s = useMemo(() => computeBatchSales(batch, vouchers), [batch, vouchers]);
  const overall = useMemo(() => (compare ? computeOverallSales(vouchers, voucherBatches, packages) : null), [compare, vouchers, voucherBatches, packages]);
  if (!s.sold) return null;
  const peak = Math.max(1, ...s.last7Days.map((d) => d.revenue));
  return (
    <details className="mb-4 rounded-2xl border border-line bg-surface text-sm" data-testid="batch-sales">
      <summary className="cursor-pointer px-4 py-2.5 font-semibold text-ink">
        Sales details <span className="ml-1 text-xs font-normal text-muted">last sale {timeAgoLabel(s.lastSaleMs).toLowerCase()}</span>
      </summary>
      <div className="grid gap-6 border-t border-line px-4 py-3 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold text-muted">How they were sold</p>
          <table className="w-full" data-testid="batch-types">
            <tbody className="divide-y divide-line-soft">
              {s.byType.map((row) => (
                <tr key={row.type}>
                  <td className="py-1.5 text-ink-2">{row.type}</td>
                  <td className="py-1.5 text-right font-semibold text-ink">{row.count}</td>
                  <td className="py-1.5 text-right text-muted">{money(row.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {overall && overall.revenue > 0 && (
            <p className="mt-2 text-xs text-muted">{Math.round((s.revenue / overall.revenue) * 100)}% of all your voucher sales. <Link href="/dashboards/revenue" className="font-semibold text-ink hover:underline">See all sales</Link></p>
          )}
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-muted">Last 7 days</p>
          <div className="flex items-end gap-2" data-testid="batch-days">
            {s.last7Days.map((d, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${d.label}: ${money(d.revenue)}`}>
                <div className="flex h-14 w-full items-end"><div className="w-full rounded-t bg-primary" style={{ height: `${d.revenue === 0 ? 2 : Math.max(8, (d.revenue / peak) * 100)}%`, opacity: d.revenue === 0 ? 0.25 : 1 }} /></div>
                <span className="text-[10px] text-muted">{d.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}
