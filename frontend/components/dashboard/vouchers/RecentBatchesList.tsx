"use client";

import { useState } from "react";
import Link from "next/link";
import { Layers, ChevronRight, ChevronDown, Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { money } from "../shared/currency";
import type { VoucherBatch } from "../shared/types";
import { computeBatchSales } from "./batchSales";

const batchPrice = (price: string) => {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function RecentBatchesList({ batches }: { batches: VoucherBatch[] }) {
  const [expanded, setExpanded] = useState(false);
  const { vouchers, deleteVoucherBatches } = useDashboard();
  // Batches ticked for "Delete selected". Ids of batches no longer listed are ignored.
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);

  if (batches.length === 0) {
    return null;
  }

  const selected = batches.filter((b) => picked.has(b.id));
  const allPicked = selected.length === batches.length;
  const selectedVouchers = selected.reduce((sum, b) => sum + b.count, 0);

  function toggle(id: string) {
    setConfirming(false);
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setConfirming(false);
    setPicked(allPicked ? new Set() : new Set(batches.map((b) => b.id)));
  }

  function deleteSelected() {
    deleteVoucherBatches(selected.map((b) => b.id));
    setPicked(new Set());
    setConfirming(false);
  }

  return (
    <article data-testid="voucher-batches" className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setExpanded((current) => !current)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-soft/40"
      >
        <span className="flex items-center gap-2">
          <Layers size={16} className="text-ink" />
          <h3 className="text-sm font-bold text-ink">Batches</h3>
          <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-muted">
            {batches.length}
          </span>
        </span>
        <ChevronDown
          size={18}
          className={`text-faint transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line-soft bg-soft-2 px-5 py-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-2">
            <input
              type="checkbox"
              checked={allPicked}
              ref={(el) => {
                if (el) el.indeterminate = selected.length > 0 && !allPicked;
              }}
              onChange={toggleAll}
              aria-label="Select all batches"
              className="h-4 w-4 accent-focus"
            />
            Select all
          </label>
          {selected.length > 0 && (
            <span className="text-xs text-muted">
              {selected.length} selected · {selectedVouchers} voucher{selectedVouchers === 1 ? "" : "s"}
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {confirming ? (
              <>
                <span className="text-xs text-red-600">
                  Move {selected.length} batch{selected.length === 1 ? "" : "es"} and their vouchers to the Trash? Those vouchers stop working until restored.
                </span>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Yes, delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={selected.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-surface px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 size={13} />
                Delete selected
              </button>
            )}
          </span>
        </div>
      )}

      {expanded && (
        <div className="max-h-[420px] divide-y divide-line-soft overflow-y-auto border-t border-line-soft">
          {batches.map((batch) => {
            const sales = computeBatchSales(batch, vouchers);
            return (
              <div key={batch.id} className="flex items-center gap-3 px-5 py-3.5">
                <input
                  type="checkbox"
                  checked={picked.has(batch.id)}
                  onChange={() => toggle(batch.id)}
                  aria-label={`Select batch ${batch.reference}`}
                  className="h-4 w-4 shrink-0 accent-focus"
                />
                <Link
                  href={`/dashboards/vouchers/batch/${batch.id}`}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 transition hover:opacity-80"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink">
                      {batch.reference}
                      {batch.isGiveaway && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                          Giveaway
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted">
                      {batch.count} voucher{batch.count === 1 ? "" : "s"} ·{" "}
                      {batch.packageName} · {batch.createdAt}
                    </p>
                    <p data-testid={`batch-row-sales-${batch.id}`} className="text-xs font-semibold text-ink-2">
                      Sold {sales.sold}/{sales.total} · {money(sales.revenue)}
                    </p>
                    {!batch.isGiveaway && (
                      <p data-testid={`batch-row-total-${batch.id}`} className="text-[11px] text-muted">
                        Total {batch.count} × {money(batchPrice(batch.price))} = {money(batch.count * batchPrice(batch.price))}
                      </p>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink">
                    Open
                    <ChevronRight size={13} />
                  </span>
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
