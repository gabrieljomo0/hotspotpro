"use client";
import { voucherBusinessName } from "@/components/dashboard/shared/types";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";
import { policyForAgent } from "@/components/dashboard/agents/portalRules";

import { use, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Plus, Gift, Printer, Layers, Bookmark, ChevronDown, Search, Copy, Eye, X } from "lucide-react";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { VoucherPrintSheet, type PrintItem } from "@/components/agent-portal/VoucherPrintSheet";
import type { AgentProfile, Voucher } from "@/components/dashboard/shared/types";
import { isUsedUp } from "@/components/dashboard/vouchers/usedUp";
import { sym } from "@/components/dashboard/shared/currency";
import { parsePrice } from "@/components/agent-portal/salesData";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { inPeriod, type RevenuePeriod, defaultPeriod } from "@/components/dashboard/agents/directory/revenuePeriod";

// Only needed once "Generate Vouchers" is clicked.
const AgentGenerateVouchersModal = dynamic(
  () => import("@/components/agent-portal/AgentGenerateVouchersModal").then((m) => m.AgentGenerateVouchersModal),
  { ssr: false },
);

const STATUS_CLASS: Record<string, string> = {
  Available: "bg-soft text-ink",
  Used: "bg-slate-200 text-slate-700",
  Expired: "bg-red-100 text-red-700",
};

// Laid out like the business Vouchers page: the sales line, status tiles that filter the list,
// one filter row (package, batch, dates), then every voucher. The agent's batches are below
// (folded), where a batch's codes — or all codes — can be viewed and printed.

// Status tiles, counted the same way as on the business Vouchers page.
const TILES: { key: string; label: string; dot: string; test: (v: Voucher) => boolean }[] = [
  { key: "All", label: "All", dot: "var(--hp-ink-2)", test: () => true },
  { key: "Available", label: "Available", dot: "#16a34a", test: (v) => v.status === "Available" },
  { key: "Online", label: "Sold online", dot: "#2563eb", test: (v) => v.saleType === "Online" && v.status === "Used" },
  { key: "Walk-in", label: "Sold walk-in", dot: "#7c3aed", test: (v) => v.saleType !== "Online" && v.saleType !== "Giveaway" && v.saleType !== "Free Trial" && v.status === "Used" },
  { key: "Used", label: "Used up", dot: "#64748b", test: (v) => isUsedUp(v) },
  { key: "Expired", label: "Expired", dot: "#dc2626", test: (v) => v.status === "Expired" },
];
const filterClass = "h-9 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus";
function AgentVouchersView({ agent, agentId }: { agent: AgentProfile; agentId: string }) {
  const router = useRouter();
  const { voucherBatches, vouchers, voucherPresets, findAgent, branding, showToast, hotspotPolicySettings, sendVoucherSms, packages } = useDashboard();
  const smsSales = policyForAgent(agent, hotspotPolicySettings).smsVoucherSalesEnabled === true;
  const [sending, setSending] = useState<string | null>(null);

  async function sellBySms(code: string) {
    const phone = window.prompt(`Send voucher ${code} by SMS. Customer's phone number:`, "");
    if (!phone || !phone.trim()) return;
    setSending(code);
    const result = await sendVoucherSms(code, phone.trim());
    setSending(null);
    showToast(result.ok ? `Voucher ${code} sent to ${phone.trim()}.` : result.message);
  }
  const showCodes = useShowVoucherCodes();
  const [generateOpen, setGenerateOpen] = useState(false);
  const [batchesOpen, setBatchesOpen] = useState(false);
  const [tile, setTile] = useState("All");
  const [packageFilter, setPackageFilter] = useState("");
  const [period, setPeriod] = useState<RevenuePeriod>(() => ({ ...defaultPeriod(), kind: "all" }));
  const [batchFilter, setBatchFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [printItems, setPrintItems] = useState<PrintItem[]>([]);
  const listRef = useRef<HTMLElement | null>(null);

  // Own batches always; batches the admin pushed only if the agent may see them.
  const canSeeAssigned = agent.permissions["voucher.viewAssignedByAdmin"] === "Allowed";
  const myBatches = voucherBatches.filter(
    (b) => b.agentId === agent.id || (canSeeAssigned && b.assignedAgentIds.includes(agent.id)),
  );
  const batchById = new Map(myBatches.map((b) => [b.id, b]));
  const myVouchers = vouchers.filter((v) => v.agentId === agent.id || (v.batchId && batchById.has(v.batchId)));

  const canGenerate =
    settingsOf(agent).allowCreateVouchers &&
    (agent.permissions["voucher.generate"] === "Allowed" || agent.permissions["voucher.sell"] === "Allowed");
  const canPrint = agent.permissions["voucher.print"] === "Allowed";
  const canBulkManage = agent.permissions["voucher.bulk"] === "Allowed";
  const canUsePresets = agent.permissions["voucher.presets"] === "Allowed";
  const presetCount = voucherPresets.filter(
    (p) => p.ownerAgentId === agent.id || p.pushedToAgentIds.includes(agent.id),
  ).length;

  const activeBatch = batchFilter ? batchById.get(batchFilter) : undefined;
  // Package, batch and dates narrow both the tiles and the list; a tile then picks a status.
  const inScope = myVouchers.filter(
    (v) =>
      (!activeBatch || v.batchId === activeBatch.id) &&
      (!packageFilter || v.packageName === packageFilter) &&
      (period.kind === "all" || inPeriod(v.generatedAtMs, period)),
  );
  const tileTest = TILES.find((t) => t.key === tile)?.test ?? (() => true);
  const q = query.trim().toLowerCase();
  const visible = inScope.filter(
    (v) => tileTest(v) && (!q || v.code.toLowerCase().includes(q) || v.packageName.toLowerCase().includes(q)),
  );
  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const sold = myVouchers.filter(isPaidSale);
  const salesTotal = sold.reduce((sum, v) => sum + saleAmount(v, priceByPackage), 0);
  const filtered = !!(activeBatch || packageFilter || period.kind !== "all");
  const packageNames = [...new Set(myVouchers.map((v) => v.packageName))];
  const allVisibleSelected = visible.length > 0 && visible.every((v) => selected.includes(v.code));

  function toPrintItems(list: Voucher[]): PrintItem[] {
    return list.map((v) => {
      const batch = v.batchId ? batchById.get(v.batchId) : undefined;
      return {
        code: v.code,
        password: v.password,
        packageName: v.packageName,
        price: localizeAmountString(batch?.price ?? ""),
        design: batch?.printDesign ?? "minimal-frame",
      };
    });
  }

  function viewBatch(batchId: string | null) {
    setBatchFilter(batchId);
    setQuery("");
    setSelected([]);
    setTimeout(() => listRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 0);
  }

  async function copyCodes(codes: string[]) {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      showToast(`${codes.length} voucher code(s) copied.`);
    } catch {
      showToast("Couldn't copy — select the codes by hand.");
    }
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Vouchers</h1>
          <p data-testid="voucher-sales-line" className="mt-1 text-sm text-muted">
            <b className="text-ink">
              {sym()} {salesTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </b>{" "}
            sales · {sold.length} used of {myVouchers.length}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canBulkManage && (
            <Link
              href={`/agent-portal/${agentId}/vouchers/bulk`}
              data-testid="bulk-actions-link"
              className="inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold text-ink hover:bg-soft"
            >
              <Layers size={16} />
              Bulk Actions
            </Link>
          )}
          {canUsePresets && (
            <Link
              href={`/agent-portal/${agentId}/vouchers/presets`}
              className="inline-flex items-center gap-2 rounded-xl bg-soft px-4 py-2.5 text-sm font-bold text-ink hover:bg-line"
            >
              <Bookmark size={16} />
              Generate from Preset
              {presetCount > 0 && (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-on-primary">{presetCount}</span>
              )}
            </Link>
          )}
          {canGenerate && (
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              <Plus size={16} />
              Generate Vouchers
            </button>
          )}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-1.5 sm:gap-2 lg:grid-cols-6" data-testid="voucher-filters">
        {TILES.map((t) => {
          const active = tile === t.key;
          return (
            <button
              type="button"
              key={t.key}
              onClick={() => setTile(t.key)}
              aria-pressed={active}
              data-testid={`voucher-filter-${t.key.toLowerCase()}`}
              className={`min-w-0 rounded-xl border px-3 py-2.5 text-left transition ${
                active ? "border-focus bg-surface shadow-sm ring-1 ring-focus" : "border-line bg-surface hover:border-line-strong"
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.dot }} />
                <span className="truncate">{t.label}</span>
              </span>
              <span className="mt-0.5 block text-2xl font-black tabular-nums text-ink">{inScope.filter(t.test).length}</span>
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5" data-testid="voucher-filter-row">
        <select aria-label="Package" value={packageFilter} onChange={(e) => setPackageFilter(e.target.value)} className={filterClass}>
          <option value="">All packages</option>
          {packageNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <select aria-label="Batch" value={batchFilter ?? ""} onChange={(e) => viewBatch(e.target.value || null)} className={filterClass}>
          <option value="">All batches</option>
          {myBatches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.reference}
            </option>
          ))}
        </select>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setPackageFilter("");
              setBatchFilter(null);
              setPeriod({ ...defaultPeriod(), kind: "all" });
            }}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs font-semibold text-muted hover:bg-soft"
          >
            <X size={13} />
            Clear
          </button>
        )}
        <div className="ml-auto">
          <RevenuePeriodPicker period={period} onChange={(next) => setPeriod({ ...next, timeFrom: "", timeTo: "" })} align="end" testId="voucher-period" />
        </div>
      </div>

      {/* ── Voucher list ── */}
      <article
        ref={listRef}
        data-testid="voucher-list"
        className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-ink">
              <span data-testid="voucher-count">{visible.length}</span> voucher{visible.length === 1 ? "" : "s"}
            </h3>
            <p className="text-xs text-muted">
              {activeBatch ? (
                <>
                  Showing batch{" "}
                  <span data-testid="batch-chip" className="inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 font-semibold text-ink">
                    {activeBatch.reference}
                    <button type="button" aria-label="Show all batches" onClick={() => viewBatch(null)}>
                      <X size={11} />
                    </button>
                  </span>
                </>
              ) : (
                "From all your batches."
              )}
            </p>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              data-testid="voucher-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search code or package..."
              className="h-10 w-64 rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
        </div>

        {selected.length > 0 && (
          <div data-testid="voucher-selection" className="flex flex-wrap items-center gap-3 border-y bg-soft px-5 py-3">
            <strong className="text-sm text-ink">{selected.length} selected</strong>
            <button
              type="button"
              data-testid="copy-selected"
              onClick={() => copyCodes(selected)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-soft px-3 py-2 text-xs font-semibold text-ink hover:bg-line"
            >
              <Copy size={13} />
              Copy codes
            </button>
            {canPrint && (
              <button
                type="button"
                data-testid="print-selected"
                onClick={() => setPrintItems(toPrintItems(myVouchers.filter((v) => selected.includes(v.code))))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover"
              >
                <Printer size={13} />
                Print selected
              </button>
            )}
            <button type="button" onClick={() => setSelected([])} className="ml-auto text-xs font-semibold text-ink hover:underline">
              Deselect all
            </button>
          </div>
        )}

        <div className="overflow-x-auto border-t border-line-soft">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead className="bg-soft-2 text-muted">
              <tr>
                <th className="px-5 py-3">
                  <input
                    type="checkbox"
                    data-testid="voucher-select-all"
                    checked={allVisibleSelected}
                    onChange={() => {
                      const codes = visible.map((v) => v.code);
                      setSelected((current) =>
                        allVisibleSelected ? current.filter((c) => !codes.includes(c)) : [...new Set([...current, ...codes])],
                      );
                    }}
                    aria-label="Select all visible vouchers"
                  />
                </th>
                <th className="px-4 py-3 font-semibold">Voucher Code</th>
                <th className="px-4 py-3 font-semibold">Package</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Delivery</th>
                <th className="px-4 py-3 font-semibold">Sale Type</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 font-semibold">Sold by</th>
                <th className="px-4 py-3 font-semibold">Generated</th>
                {smsSales && <th className="px-4 py-3 font-semibold">Sell</th>}
              </tr>
            </thead>
            <tbody data-testid="voucher-rows">
              {visible.length === 0 && (
                <tr>
                  <td colSpan={smsSales ? 11 : 10} className="px-5 py-10 text-center text-sm text-faint">
                    {myVouchers.length === 0 ? "No vouchers yet." : "No vouchers match these filters."}
                  </td>
                </tr>
              )}
              {visible.map((v) => (
                <tr
                  key={v.code}
                  data-testid="voucher-row"
                  className={`border-t hover:bg-soft-2 ${selected.includes(v.code) ? "bg-soft-2" : ""}`}
                >
                  <td className="px-5 py-3">
                    <input
                      type="checkbox"
                      checked={selected.includes(v.code)}
                      onChange={() =>
                        setSelected((current) => (current.includes(v.code) ? current.filter((c) => c !== v.code) : [...current, v.code]))
                      }
                      aria-label={`Select ${v.code}`}
                    />
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold text-ink">{showCodes ? v.code : maskCode(v.code)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold text-ink">{v.packageName}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${STATUS_CLASS[v.status] ?? STATUS_CLASS.Used}`}>
                      {v.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full px-2.5 py-1 text-xs font-semibold text-ink-2">{v.delivery}</span>
                  </td>
                  <td className="px-4 py-3 text-ink-2">{v.saleType}</td>
                  <td className="px-4 py-3 font-mono text-ink-2">{v.usedByCustomerId ?? "—"}</td>
                  <td className="px-4 py-3 text-ink-2">{v.redeemerPhone ?? "—"}</td>
                  <td className="px-4 py-3 text-ink-2">{findAgent(v.agentId)?.name ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{v.generatedAt}</td>
                  {smsSales && (
                    <td className="px-4 py-3">
                      {v.status === "Available" && (
                        <button
                          type="button"
                          data-testid="voucher-sell-sms"
                          disabled={sending === v.code}
                          onClick={() => void sellBySms(v.code)}
                          className="whitespace-nowrap rounded-lg border border-focus px-2.5 py-1 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
                        >
                          {sending === v.code ? "Sending…" : "Send by SMS"}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      {/* ── Your batches (below the list, folded until opened) ── */}
      <article
        data-testid="all-batches"
        className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <button
            type="button"
            data-testid="batches-toggle"
            aria-expanded={batchesOpen}
            onClick={() => setBatchesOpen((open) => !open)}
            className="flex items-center gap-2 text-left"
          >
            <Layers size={16} className="text-ink" />
            <h3 className="text-base font-bold text-ink">Your batches</h3>
            <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-muted">{myBatches.length}</span>
            <ChevronDown size={18} className={`text-faint transition-transform ${batchesOpen ? "rotate-180" : ""}`} />
          </button>
          {myBatches.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="view-all"
                onClick={() => viewBatch(null)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft-2"
              >
                <Eye size={13} />
                View all codes
              </button>
              {canPrint && (
                <button
                  type="button"
                  data-testid="print-all"
                  onClick={() => setPrintItems(toPrintItems(myVouchers))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover"
                >
                  <Printer size={13} />
                  Print all codes
                </button>
              )}
            </div>
          )}
        </div>

        {batchesOpen && (
          <div className="max-h-[420px] divide-y divide-line-soft overflow-y-auto border-t border-line-soft">
            {myBatches.length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-faint">
                No voucher batches yet.
                {canGenerate && (
                  <>
                    {" "}
                    <button type="button" onClick={() => setGenerateOpen(true)} className="font-semibold text-ink hover:underline">
                      Generate your first batch →
                    </button>
                  </>
                )}
              </p>
            )}
            {myBatches.map((batch) => {
              const list = myVouchers.filter((v) => v.batchId === batch.id);
              const available = list.filter((v) => v.status === "Available").length;
              const used = list.filter((v) => v.status === "Used").length;
              const active = batchFilter === batch.id;
              return (
                <div
                  key={batch.id}
                  data-testid="batch-row"
                  className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 ${active ? "bg-soft" : "hover:bg-soft-2"}`}
                >
                  <div className="min-w-0">
                    <Link
                      href={`/agent-portal/${agentId}/vouchers/batch/${batch.id}`}
                      className="font-bold text-ink hover:text-ink hover:underline"
                    >
                      {batch.reference}
                    </Link>
                    {batch.isGiveaway && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-ink">
                        <Gift size={10} /> Giveaway
                      </span>
                    )}
                    <p className="text-xs text-muted">
                      {batch.count} voucher{batch.count === 1 ? "" : "s"} · {batch.packageName} · {batch.createdAt} ·{" "}
                      <span className="text-ink">{available} available</span> · {used} used
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="batch-view"
                      onClick={() => viewBatch(batch.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-ink hover:bg-soft-2"
                    >
                      <Eye size={13} />
                      View codes
                    </button>
                    {canPrint && (
                      <button
                        type="button"
                        data-testid="batch-print"
                        onClick={() => setPrintItems(toPrintItems(list))}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft-2"
                      >
                        <Printer size={13} />
                        Print
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </article>

      <VoucherPrintSheet items={printItems} businessName={voucherBusinessName(branding)} onDone={() => setPrintItems([])} />

      {canGenerate && (
        <AgentGenerateVouchersModal
          open={generateOpen}
          agent={agent}
          onClose={() => setGenerateOpen(false)}
          onGenerated={(batchId) => {
            setGenerateOpen(false);
            router.push(`/agent-portal/${agentId}/vouchers/batch/${batchId}`);
          }}
        />
      )}
    </section>
  );
}

export default function AgentVouchersPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="voucher.view"
      featureLabel="Vouchers"
      render={(agent) => <AgentVouchersView agent={agent} agentId={agentId} />}
    />
  );
}
