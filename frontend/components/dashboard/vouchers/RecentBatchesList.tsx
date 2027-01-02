"use client";

import { useState } from "react";
import Link from "@/components/shared/AppLink";
import { Layers, ChevronRight, ChevronDown } from "lucide-react";

import { money } from "../shared/currency";
import type { Voucher, VoucherBatch } from "../shared/types";
import { BatchActions } from "./BatchActions";
import { computeBatchSales } from "./batchSales";
import { isUsedUp } from "./usedUp";

type Show = "all" | "active" | "finished";
const SHOW: [Show, string][] = [["all", "All"], ["active", "Active"], ["finished", "Finished"]];

const batchPrice = (price: string) => {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function RecentBatchesList({ batches: all, vouchers, holderOf }: {
  batches: VoucherBatch[];
  /** The vouchers of the side that is open: only these are counted and printed. */
  vouchers: Voucher[];
  /** On the agents' side: whose voucher it is. */
  holderOf?: (voucher: Voucher | undefined) => string;
}) {
  const [show, setShow] = useState<Show>("all");
  const [expanded, setExpanded] = useState(false);
  // Batches ticked for the Actions menu. Ids of batches no longer listed are ignored.
  const [picked, setPicked] = useState<Set<string>>(() => new Set());

  if (all.length === 0) {
    return null;
  }

  // Finished: every voucher of the batch was used up or has expired.
  const working = new Set(vouchers.filter((v) => v.batchId && !isUsedUp(v)).map((v) => v.batchId));
  const isFinished = (b: VoucherBatch) => b.count > 0 && !working.has(b.id);
  const finished = all.filter(isFinished).length;
  const batches = show === "all" ? all : all.filter((b) => isFinished(b) === (show === "finished"));

  const selected = batches.filter((b) => picked.has(b.id));
  const allPicked = batches.length > 0 && selected.length === batches.length;
  const selectedVouchers = selected.reduce((sum, b) => sum + b.count, 0);

  function toggle(id: string) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setPicked(allPicked ? new Set() : new Set(batches.map((b) => b.id)));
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
            {all.length}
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
          <span className="flex rounded-lg bg-soft p-0.5" role="radiogroup" aria-label="Which batches">
            {SHOW.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={show === id} data-testid={`batches-${id}`} onClick={() => { setShow(id); setPicked(new Set()); }} className={`rounded-md px-3 py-1 text-xs font-semibold ${show === id ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>
                {label} {id === "all" ? all.length : id === "finished" ? finished : all.length - finished}
              </button>
            ))}
          </span>
          {selected.length > 0 && (
            <span className="text-xs text-muted">
              {selected.length} selected · {selectedVouchers} voucher{selectedVouchers === 1 ? "" : "s"}
            </span>
          )}
          <span className="ml-auto"><BatchActions batches={selected} vouchers={vouchers} onDone={() => setPicked(new Set())} /></span>
        </div>
      )}

      {expanded && (
        <div className="max-h-[420px] divide-y divide-line-soft overflow-y-auto border-t border-line-soft">
          {batches.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">{show === "finished" ? "No batch is finished yet. A batch comes here when all its vouchers are used up." : "All batches are finished."}</p>}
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
                      {holderOf && <span className="ml-2 text-sm font-semibold text-muted" data-testid="batch-holder">{holderOf(vouchers.find((v) => v.batchId === batch.id))}</span>}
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
