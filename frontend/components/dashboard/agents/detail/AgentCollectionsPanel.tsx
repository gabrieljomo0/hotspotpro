"use client";

// The settlement side of one agent: what they owe you for vouchers they sold
// from stock you gave them, what you've collected, and the history of
// collections. Vouchers an agent generated and paid for from their wallet are
// not part of this — they were paid for up front.

import { sym } from "@/components/dashboard/shared/currency";
import { useMemo, useState } from "react";
import { Search, Trash2, Wallet2 } from "lucide-react";
import { InfoTip } from "../../shared/InfoTip";

import { ConfirmDialog } from "../../shared/ConfirmDialog";
import type { AgentCollection, AgentLedger } from "../agentLedger";

function money(value: number) {
  return `${sym()} ${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dateLabel(ms: number) {
  return new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function Figure({ label, value, note, tone, testId }: { label: string; value: string; note: string; tone?: string; testId: string }) {
  return (
    <div className="px-5 py-3.5" data-testid={testId}>
      <p className="text-xs text-muted">{label}</p>
      <p className="text-xl font-black tabular-nums text-ink">{value}</p>
      <p className="text-xs font-semibold" style={{ color: tone ?? "var(--hp-muted, #737373)" }}>{note}</p>
    </div>
  );
}

export function AgentCollectionsPanel({
  agentName,
  ledger,
  collections,
  sharedVouchers,
  hasGivenStock,
  onRecord,
  onDelete,
}: {
  agentName: string;
  ledger: AgentLedger;
  collections: AgentCollection[];
  // Vouchers in batches shared with other agents, which can't be attributed.
  sharedVouchers: number;
  hasGivenStock: boolean;
  onRecord: () => void;
  onDelete: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState<AgentCollection | null>(null);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return collections;
    return collections.filter((collection) =>
      [collection.reference, collection.note, collection.method, String(collection.amount), collection.recordedBy]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [collections, query]);

  const overpaid = ledger.balance < 0;

  return (
    <div data-testid="collections-panel">
      <article id="collection-history" className="scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface" style={{ borderTop: "4px solid #f59e0b" }}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-3.5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            Collections
            <InfoTip label="How collections work">
              Money you collect from {agentName} for vouchers pushed to them (a batch pushed to them alone). So far{" "}
              <strong>{money(ledger.owedGross)}</strong> from {ledger.consignedSold} sold. Each collection reduces what they owe, oldest
              sales first. Vouchers they made themselves are paid from their wallet, so they never show here.
              {sharedVouchers > 0 && (
                <span data-testid="shared-note" className="mt-2 block">
                  Not counted: {sharedVouchers} voucher{sharedVouchers === 1 ? "" : "s"} in batches shared with other agents.
                </span>
              )}
            </InfoTip>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {collections.length > 0 && (
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search"
                  aria-label="Search collections"
                  className="h-9 w-44 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
                />
              </div>
            )}
            <button
              type="button"
              onClick={onRecord}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover"
            >
              <Wallet2 size={14} />
              Record collection
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 divide-line-soft border-b border-line-soft lg:grid-cols-4 lg:divide-x">
          <Figure testId="ledger-unsettled" label="Unsettled vouchers" value={String(ledger.unsettledVouchers)} note={`${money(Math.max(0, ledger.balance))} pending`} tone="#d97706" />
          <Figure testId="ledger-collected" label="Collected" value={money(ledger.totalCollected)} note={`${ledger.collectionsCount} collection${ledger.collectionsCount === 1 ? "" : "s"}`} tone="#16a34a" />
          <Figure testId="ledger-month" label="This month" value={money(ledger.collectedThisMonth)} note={`${ledger.collectionsThisMonthCount} this month`} />
          <Figure testId="ledger-balance" label={overpaid ? "Paid ahead" : "Still owed"} value={money(Math.abs(ledger.balance))} note={overpaid ? "Credit for next time" : "After collections"} tone={overpaid ? "#16a34a" : "#d97706"} />
        </div>
        {!hasGivenStock && (
          <p className="border-b border-line-soft px-5 py-2.5 text-xs text-muted" data-testid="ledger-explainer">
            Nothing to collect yet: no vouchers have been pushed to {agentName} alone.
          </p>
        )}

        {collections.length === 0 ? (
          <div className="px-6 py-6 text-center" data-testid="collections-empty">
            <p className="text-sm font-bold text-ink">No collections yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              Record money you collect from {agentName} and it shows here.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-faint">No collections match that search.</p>
        ) : (
          <table className="w-full text-left text-sm" data-testid="collections-table">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Collected on</th>
                <th className="px-5 py-3 font-semibold">Amount</th>
                <th className="px-5 py-3 font-semibold">Method</th>
                <th className="px-5 py-3 font-semibold">Reference</th>
                <th className="px-5 py-3 font-semibold">Note</th>
                <th className="px-5 py-3 font-semibold">Recorded by</th>
                <th className="px-5 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((collection) => (
                <tr key={collection.id} className="border-t border-line-soft">
                  <td className="px-5 py-3 text-ink-2">{dateLabel(collection.collectedOnMs)}</td>
                  <td className="px-5 py-3 font-bold text-emerald-700">{money(collection.amount)}</td>
                  <td className="px-5 py-3 text-ink-2">{collection.method}</td>
                  <td className="px-5 py-3 text-ink-2">{collection.reference || "—"}</td>
                  <td className="max-w-[240px] truncate px-5 py-3 text-muted">{collection.note || "—"}</td>
                  <td className="px-5 py-3 text-muted">{collection.recordedBy}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setRemoving(collection)}
                      aria-label={`Remove the ${money(collection.amount)} collection`}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={13} />
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>

      <ConfirmDialog
        open={removing !== null}
        title="Remove this collection?"
        subtitle={removing ? `${money(removing.amount)} · ${dateLabel(removing.collectedOnMs)}` : undefined}
        confirmLabel="Yes, remove it"
        cancelLabel="Keep it"
        points={[
          `${agentName}'s ledger balance goes back up by ${removing ? money(removing.amount) : "that amount"}.`,
          "Use this to fix a collection you recorded by mistake. It isn't a refund.",
          "This can't be undone — you'd record it again as a new collection.",
        ]}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) onDelete(removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
}
