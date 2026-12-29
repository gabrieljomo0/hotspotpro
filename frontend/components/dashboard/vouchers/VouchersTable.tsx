"use client";

// The list of vouchers, on the Vouchers page and inside a batch: search, one voucher's own actions (three dots),
// and tick boxes with one Actions menu for all the ticked ones.

import { priceLookup } from "../overview/revenueSeries";
import { money } from "../shared/currency";
import { isPaidSale, saleAmount } from "../shared/sale";
import Link from "next/link";
import { useState } from "react";
import { Check, Copy, Search } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { isUsedUp, voucherState } from "./usedUp";
import type { Voucher } from "../shared/types";
import { voucherUsageHref } from "../active-users/ActiveUserActionsMenu";
import { BatchVoucherRow } from "./BatchVoucherRow";
import { TickedVoucherActions } from "./TickedVoucherActions";
import { VoucherActions } from "./VoucherActions";
import { saveVoucherFile } from "./voucherFile";
import { voucherParts } from "./voucherLeft";

/** Day and time, e.g. "22 Dec 2026, 14:05". */
function stamp(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
/** When the voucher was sold, for vouchers that have been sold (signed in with). */
function soldWhen(v: Voucher) {
  if (v.status === "Available") return "";
  return v.usedAtMs ? stamp(v.usedAtMs) : v.activatedAtMs ? stamp(v.activatedAtMs) : "";
}

export function VouchersTable({
  vouchers,
  onDelete,
  inBatch = false,
  title,
  holderOf,
}: {
  /** On the agents' side: whose voucher it is. */
  holderOf?: (voucher: Voucher) => string;
  vouchers: Voucher[];
  /** On a batch page: rows with time and data left (BatchVoucherRow). */
  inBatch?: boolean;
  title?: string;
  onDelete: (codeOrCodes: string | string[]) => void;
}) {
  const { onlineCodes, outOfRange, packages, voucherBatches, showToast } = useDashboard();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);

  const visibleVouchers = vouchers.filter(
    (v) =>
      !query ||
      v.code.toLowerCase().includes(query.toLowerCase()) ||
      v.packageName.toLowerCase().includes(query.toLowerCase()),
  );

  const allVisibleSelected =
    visibleVouchers.length > 0 &&
    visibleVouchers.every((v) => selectedCodes.includes(v.code));

  function toggleSelectAllVisible() {
    const visibleCodesList = visibleVouchers.map((v) => v.code);
    if (allVisibleSelected) {
      setSelectedCodes((current) =>
        current.filter((code) => !visibleCodesList.includes(code)),
      );
    } else {
      setSelectedCodes((current) => [
        ...new Set([...current, ...visibleCodesList]),
      ]);
    }
  }

  function toggleSelectOne(code: string) {
    setSelectedCodes((current) =>
      current.includes(code)
        ? current.filter((c) => c !== code)
        : [...current, code],
    );
  }

  // In a batch: no column for something none of its vouchers has.
  const parts = vouchers.map((v) => voucherParts(v, packages.find((p) => p.name === v.packageName)));
  const columns = { time: parts.some((p) => p.time), data: parts.some((p) => p.data) };
  const prices = priceLookup(packages);
  const ticked = vouchers.filter((v) => selectedCodes.includes(v.code));

  function downloadTicked() {
    saveVoucherFile(`vouchers-${new Date().toISOString().slice(0, 10)}`, ticked, voucherBatches, packages);
    showToast(`${ticked.length} voucher(s) downloaded.`);
  }

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // clipboard unavailable — code is still visible in the table
    }
  }

  return (
    <article data-testid="vouchers-table" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h3 className="text-sm font-bold text-ink">
          {title ?? `${vouchers.length} voucher${vouchers.length === 1 ? "" : "s"}`}
        </h3>
        <div className="flex flex-wrap items-center gap-2" data-testid="voucher-bulk-bar">
          {ticked.length > 0 ? (
            <button type="button" onClick={() => setSelectedCodes([])} className="px-1 text-sm font-semibold text-muted hover:text-ink hover:underline">Untick all</button>
          ) : visibleVouchers.length > 0 && <button type="button" onClick={toggleSelectAllVisible} className="px-1 text-sm font-semibold text-muted hover:text-ink hover:underline">Tick all</button>}
          <TickedVoucherActions ticked={ticked} onDone={() => setSelectedCodes([])} onDelete={onDelete} onDownload={downloadTicked} />
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={inBatch ? "Search code" : "Search code or package"}
              aria-label="Search vouchers"
              className="h-9 w-56 max-w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className={`w-full text-left text-sm ${inBatch ? "max-md:block md:min-w-[860px]" : "min-w-[960px]"}`}>
          <thead className={`bg-soft/50 text-xs text-muted ${inBatch ? "max-md:hidden" : ""}`}>
            {inBatch && (
              <tr>
                <th className="py-2.5 pl-4 pr-3 font-semibold">
                  <span className="flex items-center gap-3">
                    <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} aria-label="Tick all vouchers in this list" className="h-5 w-5 cursor-pointer accent-focus" /> Voucher
                  </span>
                </th>
                {["Status", "Customer and sale", columns.time && "Time left", columns.data && "Data left"].filter((name) => name !== false).map((name) => <th key={name} className="px-3 py-2.5 font-semibold">{name}</th>)}
                <th className="w-12 py-2.5 pl-3 pr-4" aria-label="Actions" />
              </tr>
            )}
            {!inBatch && <tr>
              <th className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  aria-label="Tick all vouchers in this list"
                  className="h-4 w-4 cursor-pointer accent-focus"
                />
              </th>
              <th className="px-3 py-2.5 font-semibold">Code</th>
              <th className="px-3 py-2.5 font-semibold">Package</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Sold as</th>
              <th className="px-3 py-2.5 font-semibold">Customer</th>
              {holderOf && <th className="px-3 py-2.5 font-semibold">Agent</th>}
              <th className="px-3 py-2.5 font-semibold">Created</th>
              <th className="px-3 py-2.5 font-semibold">Sold · first sign-in</th>
              <th className="w-12 px-3 py-2.5" aria-label="Actions" />
            </tr>}
          </thead>

          <tbody className={inBatch ? "max-md:block" : undefined}>
            {visibleVouchers.length === 0 && (
              <tr className={inBatch ? "max-md:block" : undefined}>
                <td
                  colSpan={11}
                  className={`px-5 py-10 text-center text-sm text-faint ${inBatch ? "max-md:block" : ""}`}
                >
                  No vouchers match this filter.
                </td>
              </tr>
            )}

            {visibleVouchers.map((voucher) => {
              if (inBatch) {
                return <BatchVoucherRow key={voucher.code} columns={columns} voucher={voucher} ticked={selectedCodes.includes(voucher.code)} copied={copiedCode === voucher.code} soldAt={soldWhen(voucher)} onTick={() => toggleSelectOne(voucher.code)} onCopy={() => void handleCopy(voucher.code)} onDelete={onDelete} />;
              }

              return (
                <tr
                  key={voucher.code}
                  className={`border-t border-line-soft transition hover:bg-soft/40 ${
                    selectedCodes.includes(voucher.code) ? "bg-tint/40" : ""
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedCodes.includes(voucher.code)}
                      onChange={() => toggleSelectOne(voucher.code)}
                      aria-label={`Tick ${voucher.code}`}
                      className="h-4 w-4 cursor-pointer accent-focus"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      {voucher.status !== "Available" ? (
                        <Link
                          href={voucherUsageHref(voucher.code)}
                          data-testid="voucher-details-link"
                          title="See this voucher's details: times, data used, devices and sites visited"
                          className="font-mono font-semibold text-ink hover:underline"
                        >
                          {voucher.code}
                        </Link>
                      ) : (
                        <span className="font-mono font-semibold text-ink">{voucher.code}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(voucher.code)}
                        className="rounded p-1 text-faint hover:bg-soft hover:text-ink"
                        aria-label="Copy voucher code"
                        title="Copy code"
                      >
                        {copiedCode === voucher.code ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      </button>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{voucher.packageName}</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ background: voucherState(voucher).color }}
                      />
                      {voucherState(voucher).label}
                    </span>
                    {/* Signed in and still running: is the customer's device online now? */}
                    {voucher.activatedAtMs && !isUsedUp(voucher) && (
                      <span data-testid="voucher-online" className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold ${onlineCodes.has(voucher.code.toUpperCase()) ? "is-on" : "is-off"}`}>
                        <span className={`h-2 w-2 rounded-full ${onlineCodes.has(voucher.code.toUpperCase()) ? "is-on-dot" : "is-off-dot"}`} />
                        {onlineCodes.has(voucher.code.toUpperCase()) ? "Online" : outOfRange.has(voucher.code.toUpperCase()) ? "Out of range" : "Offline"}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">
                    {voucher.saleType}
                    {voucher.autoRenew && <span className="block text-[11px] text-faint">Auto renew</span>}
                    {/* "Printed" is just the default for made-in-bulk vouchers, so only show real deliveries (SMS, WhatsApp, Online). */}
                    {voucher.delivery !== "Printed" && <span className="block text-[11px] text-faint">{voucher.delivery}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">
                    {voucher.redeemerPhone ?? (voucher.usedByCustomerId ? <span className="font-mono">{voucher.usedByCustomerId}</span> : "—")}
                  </td>
                  {holderOf && <td className="px-3 py-2.5 text-xs font-semibold text-ink-2" data-testid="voucher-holder">{holderOf(voucher)}</td>}
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{voucher.generatedAt}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs" data-testid="voucher-sold-at">
                    {soldWhen(voucher) ? (
                      <>
                        <span className="font-semibold text-ink-2">{soldWhen(voucher)}</span>
                        {isPaidSale(voucher) && <span className="block font-semibold text-ink" data-testid="voucher-sold-for">{money(saleAmount(voucher, prices))}</span>}
                        {voucher.activatedAtMs && voucher.usedAtMs && voucher.activatedAtMs !== voucher.usedAtMs && (
                          <span className="block text-[11px] text-faint">Signed in {stamp(voucher.activatedAtMs)}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <VoucherActions voucher={voucher} onDelete={onDelete} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
}
