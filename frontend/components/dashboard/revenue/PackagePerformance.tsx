"use client";

// Package performance: one line per package with its share of the sales, growth, stock sold and data used.
// Shown on Revenue → Packages and in the Sales report. The figures come from packageResults.ts.

import { Download } from "lucide-react";

import { usePortal } from "@/components/shared/portalView";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { sym } from "@/components/dashboard/shared/currency";
import { formatBytes } from "@/components/dashboard/vouchers/voucherLeft";
import { saveTable } from "@/lib/pdf";
import type { PackageResult } from "./packageResults";

const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const COLUMNS = "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,1.2fr)]";
const changeText = (c: PackageResult["change"]) => (c === null ? "" : c === "new" ? "None before" : c === 0 ? "Same as before" : `${c > 0 ? "+" : ""}${c}%`);

function Measure({ label, value, percent, note }: { label: string; value: string; percent?: number | null; note?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold text-muted md:hidden">{label}</p>
      <p className="text-sm font-bold text-ink tabular-nums">{value}</p>
      {percent !== undefined && percent !== null && (
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
      )}
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

export function PackagePerformance({ rows, label }: { rows: PackageResult[]; label: string }) {
  const portal = usePortal();
  const mayExport = !portal || portal.can("sales.export", "reports.export");
  const best = rows[0]?.revenue > 0 ? rows[0].name : null;

  function download() {
    saveTable("package-performance", "Package performance", [
      ["Package", "Sold", "Compared with before", "Revenue", "Online", "Walk-in", "Share of sales %", "Vouchers made", "Of those sold", "Stock sold %", "Data used %", "Finished vouchers"],
      ...rows.map((r) => [r.name, r.sold, changeText(r.change), r.revenue.toFixed(2), r.online.toFixed(2), (r.revenue - r.online).toFixed(2), r.share, r.made, r.madeSold, r.soldPct ?? "", r.dataPct ?? "", r.finished]),
    ], label);
  }

  return (
    <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" data-testid="package-performance">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-1.5 text-base font-bold text-ink">
          Package performance
          <InfoTip label="About package performance">
            Share of sales: how much of the money in these dates came from the package. Sold: compared with the same length of time just before.
            Stock sold: of all the vouchers you made to sell by hand, how many sold so far (online ones are made when they are bought, so they are not
            counted). Data used: of the data customers got, how much they used by the time their voucher was over. Low means they pay for more than they
            need; near 100% means a bigger package may sell.
          </InfoTip>
        </h3>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted">{label}</p>
          {rows.length > 0 && mayExport && (
            <button type="button" onClick={download} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-bold text-ink-2 hover:bg-soft print:hidden">
              <Download size={13} /> PDF
            </button>
          )}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">No packages here yet.</p>
      ) : (
        <>
          <div className={`hidden gap-5 bg-soft-2 px-4 py-2 text-xs font-semibold text-muted md:grid ${COLUMNS}`}>
            <span>Package</span>
            <span>Share of sales</span>
            <span>Sold</span>
            <span>Stock sold</span>
            <span>Data used</span>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.name} className={`grid grid-cols-2 gap-x-5 gap-y-3 px-4 py-3 ${COLUMNS}`} data-testid="package-performance-row">
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    <span className="break-words">{r.name}</span>
                    {r.name === best && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-on-primary">Best seller</span>}
                    {r.sold === 0 && <span className="rounded-full bg-soft px-2 py-0.5 text-[11px] font-bold text-ink-2">No sales</span>}
                  </p>
                  <p className="text-sm text-ink-2">{money(r.revenue)}</p>
                  {r.online > 0 && <p className="text-xs text-muted">{r.online < r.revenue ? `${money(r.online)} online` : "All online"}</p>}
                </div>
                <Measure label="Share of sales" value={`${r.share}%`} percent={r.share} />
                <Measure label="Sold" value={r.sold.toLocaleString()} note={changeText(r.change) || undefined} />
                <Measure
                  label="Stock sold"
                  value={r.soldPct === null ? "—" : `${r.soldPct}%`}
                  percent={r.soldPct}
                  note={r.made ? `${r.madeSold.toLocaleString()} of ${r.made.toLocaleString()} made` : "None made to sell by hand"}
                />
                <Measure
                  label="Data used"
                  value={r.dataPct !== null ? `${r.dataPct}%` : r.dataEach !== null ? `${formatBytes(r.dataEach)} each` : "—"}
                  percent={r.dataPct}
                  note={r.finished === 0 ? "No finished vouchers yet" : `${r.finished.toLocaleString()} finished voucher${r.finished === 1 ? "" : "s"}${r.dataPct === null ? " · no data limit" : ""}`}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}
