"use client";

import { AgentSales } from "@/components/dashboard/vouchers/AgentSales";
import { SideSwitch, useHolderName, useVoucherSide } from "@/components/dashboard/vouchers/voucherSide";
import { isPaidSale } from "@/components/dashboard/shared/sale";
import { Suspense, useMemo, useState } from "react";
import { PeriodPicker, newPeriod, selBounds, type PeriodSel, type PeriodSize } from "@/components/dashboard/routers/detail/PeriodPicker";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import type { Voucher } from "@/components/dashboard/shared/types";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Trash2, X } from "lucide-react";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { isUsedUp, wasUsed } from "@/components/dashboard/vouchers/usedUp";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { VouchersHeader } from "@/components/dashboard/vouchers/VouchersHeader";
import { VouchersTable } from "@/components/dashboard/vouchers/VouchersTable";
import { ActiveBatchesBalance } from "@/components/dashboard/vouchers/BatchBalance";
import { RecentBatchesList } from "@/components/dashboard/vouchers/RecentBatchesList";
import { computeOverallSales } from "@/components/dashboard/vouchers/batchSales";
import { money } from "@/components/dashboard/shared/currency";

// Only ever needed once the "Generate Vouchers" button is clicked, so it's
// loaded on demand instead of shipping in this page's initial JS.
const GenerateVouchersModal = dynamic(
  () => import("@/components/dashboard/vouchers/GenerateVouchersModal").then((m) => m.GenerateVouchersModal),
  { ssr: false },
);

/** Sold: a customer has signed in with it (or it was sold online). */
function wasSold(v: Voucher) {
  return v.status !== "Available" && (v.usedAtMs != null || v.activatedAtMs != null || v.status === "Used");
}
/** Opened from the dashboard's sales card: ?by=sold&size=day&day=2026-12-22 (or size=custom&from=…&to=…). */
function periodFromUrl(params: URLSearchParams, nowMs: number): PeriodSel {
  const size = params.get("size") as PeriodSize | null;
  if (!size || !["day", "week", "month", "year", "custom", "all"].includes(size)) return newPeriod("all", nowMs);
  const base = newPeriod(size, nowMs);
  const day = params.get("day");
  const from = params.get("from");
  const to = params.get("to");
  return { ...base, ...(day ? { day } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

const filterClass =
  "h-9 rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-ink-2 outline-none focus:border-focus";

export default function VouchersPage() {
  return (
    <Suspense fallback={null}>
      <VouchersPageInner />
    </Suspense>
  );
}

function VouchersPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { side, agentId, vouchers, batches: voucherBatches, allAgents, counts, open: openSide } = useVoucherSide();
  const { holderOf } = useHolderName();
  const { deleteVoucher, routers, businessLocations, packages, hotspotPolicySettings } = useDashboard();
  // Opened from a router's page (Vouchers button): show that router's vouchers straight away.
  const linkedRouter = searchParams.get("router") ?? "";
  const linkedSite = searchParams.get("site") ?? (linkedRouter ? routers.find((r) => r.ip === linkedRouter)?.siteId ?? "" : null);
  const [filter, setFilter] = useState("All");
  const [confirmClearUsed, setConfirmClearUsed] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  // Every site to start with, so no voucher is missing from a list or a count until a site is picked.
  const fromSalesCard = searchParams.get("by") === "sold";
  const [siteFilter, setSiteFilter] = useState(linkedSite ?? "");
  const [routerFilter, setRouterFilter] = useState(linkedRouter);
  const [packageFilter, setPackageFilter] = useState("");
  const [batchQuery, setBatchQuery] = useState("");
  // When vouchers were created: All time to start; Day / Week / Month / Year / Custom narrow it down.
  const [nowMs] = useState(() => Date.now());
  const [period, setPeriod] = useState<PeriodSel>(() => periodFromUrl(searchParams, nowMs));
  // Which date the period picks: when the voucher was made, or when it was sold.
  const [dateBy, setDateBy] = useState<"made" | "sold">(fromSalesCard ? "sold" : "made");
  const byDate = (v: Voucher) => {
    if (dateBy === "sold" && !wasSold(v)) return false;
    if (fromMs === null) return true;
    const at = dateBy === "sold" ? saleTimeMs(v) : v.generatedAtMs;
    return at >= fromMs && at <= (toMs as number);
  };

  const batchById = new Map<string, (typeof voucherBatches)[number]>(
    voucherBatches.map((b) => [b.id, b]),
  );
  const routersForSiteFilter = siteFilter ? routers.filter((r) => r.siteId === siteFilter) : routers;
  const hasAnyFilter = siteFilter || routerFilter || packageFilter || batchQuery || period.id !== "all" || dateBy === "sold";

  const created = selBounds(period, nowMs, 0);
  const fromMs: number | null = period.id === "all" ? null : created.start;
  const toMs: number | null = period.id === "all" ? null : created.end - 1;

  const filteredVouchers = vouchers.filter((voucher) => {
    if (filter === "Available" && voucher.status !== "Available") return false;
    if (filter === "Expired" && !isUsedUp(voucher)) return false;
    if (filter === "Used" && !wasUsed(voucher)) return false;
    if (filter === "Online" && !(isPaidSale(voucher) && voucher.saleType === "Online")) return false;
    if (filter === "Walk-in" && !(isPaidSale(voucher) && voucher.saleType !== "Online")) return false;
    if (filter === "Free Trial" && voucher.saleType !== "Free Trial") return false;
    if (filter === "Giveaway" && voucher.saleType !== "Giveaway") return false;

    if (packageFilter && voucher.packageName !== packageFilter) return false;
    if (!byDate(voucher)) return false;

    // Searching by a specific batch ID/reference is a precise, deliberate
    // lookup — it takes priority over the site/router scope so it always
    // finds every voucher in that batch, even if the batch belongs to a
    // site other than whichever one happens to be selected right now.
    if (batchQuery) {
      const batch = voucher.batchId ? batchById.get(voucher.batchId) : null;
      if (!batch) return false;
      const q = batchQuery.toLowerCase();
      if (!batch.reference.toLowerCase().includes(q) && !batch.id.toLowerCase().includes(q)) {
        return false;
      }
    } else if (routerFilter || siteFilter) {
      const batch = voucher.batchId ? batchById.get(voucher.batchId) : null;
      if (!batch) return false;
      if (routerFilter && !batch.routerIps.includes(routerFilter)) return false;
      if (siteFilter && !routerFilter) {
        const siteRouterIps = routers.filter((r) => r.siteId === siteFilter).map((r) => r.ip);
        if (!batch.routerIps.some((ip) => siteRouterIps.includes(ip))) return false;
      }
    }
    return true;
  });

  // Only these may be cleared away: a voucher with time left still works for its customer.
  const finished = filteredVouchers.filter((v) => isUsedUp(v));

  function clearAllFilters() {
    setSiteFilter("");
    setRouterFilter("");
    setPackageFilter("");
    setBatchQuery("");
    setPeriod(newPeriod("all"));
    setDateBy("made");
  }

  // Newest sale first when looking at what was sold.
  const shownVouchers =
    dateBy === "sold" ? [...filteredVouchers].sort((a, b) => saleTimeMs(b) - saleTimeMs(a)) : filteredVouchers;
  const priceOf = (name: string) => {
    const m = String(packages.find((p) => p.name === name)?.price ?? "").match(/[\d,.]+/);
    return m ? parseFloat(m[0].replace(/,/g, "")) || 0 : 0;
  };
  const paidSold = shownVouchers.filter((v) => v.saleType !== "Giveaway" && v.saleType !== "Free Trial");
  const soldTotal = paidSold.reduce((sum, v) => sum + (v.soldPrice ?? priceOf(v.packageName)), 0);

  // Status tabs follow the active site/router/package/batch filters so overall
  // manage matches what the table shows; sales tiles stay account-wide.
  const scopedForTabs = vouchers.filter((voucher) => {
    if (packageFilter && voucher.packageName !== packageFilter) return false;
    if (!byDate(voucher)) return false;
    if (batchQuery) {
      const batch = voucher.batchId ? batchById.get(voucher.batchId) : null;
      if (!batch) return false;
      const q = batchQuery.toLowerCase();
      if (!batch.reference.toLowerCase().includes(q) && !batch.id.toLowerCase().includes(q)) return false;
    } else if (routerFilter || siteFilter) {
      const batch = voucher.batchId ? batchById.get(voucher.batchId) : null;
      if (!batch) return false;
      if (routerFilter && !batch.routerIps.includes(routerFilter)) return false;
      if (siteFilter && !routerFilter) {
        const siteRouterIps = routers.filter((r) => r.siteId === siteFilter).map((r) => r.ip);
        if (!batch.routerIps.some((ip) => siteRouterIps.includes(ip))) return false;
      }
    }
    return true;
  });

  const overallSales = useMemo(
    () => computeOverallSales(vouchers, voucherBatches, packages),
    [vouchers, voucherBatches, packages],
  );

  return (
    <section className="w-full">
      <VouchersHeader
        side={side}
        sideSwitch={<SideSwitch side={side} counts={counts} onOpen={(to) => { setFilter("All"); setBatchQuery(""); openSide(to); }} />}
        agentSales={side === "agents" && (
          <AgentSales
            vouchers={allAgents.vouchers} batches={allAgents.batches} agentId={agentId}
            onPick={(id) => { setFilter("All"); openSide("agents", id); }}
            onSold={(id) => { setFilter("Used"); openSide("agents", id); }}
          />
        )}
        vouchers={scopedForTabs}
        activeFilter={filter}
        onFilterChange={setFilter}
        onGenerateClick={() =>
          // Voucher screen setting: Classic opens the Create Vouchers page, Studio opens the generator.
          hotspotPolicySettings.voucherGenerationStyle === "Classic" ? router.push("/dashboards/vouchers/create") : setGenerateOpen(true)
        }
        salesLine={
          <span data-testid="voucher-sales-line">
            <b className="text-ink">{money(overallSales.revenue)}</b> sales · {overallSales.sold} used of {overallSales.total}
          </span>
        }
      />

      <div className="mb-4 flex flex-wrap items-start gap-1.5" data-testid="voucher-filter-row">
        <select
          aria-label="Site"
          value={siteFilter}
          onChange={(event) => {
            setSiteFilter(event.target.value);
            setRouterFilter("");
          }}
          className={filterClass}
        >
          <option value="">All sites</option>
          {businessLocations.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>

        <select aria-label="Router" value={routerFilter} onChange={(event) => setRouterFilter(event.target.value)} className={filterClass}>
          <option value="">All routers</option>
          {routersForSiteFilter.map((r) => (
            <option key={r.ip} value={r.ip}>
              {r.name.split(" (")[0]}
            </option>
          ))}
        </select>

        <select aria-label="Package" value={packageFilter} onChange={(event) => setPackageFilter(event.target.value)} className={filterClass}>
          <option value="">All packages</option>
          {packages.map((pkg) => (
            <option key={pkg.id} value={pkg.name}>
              {pkg.name}
            </option>
          ))}
        </select>

        <input
          aria-label="Batch"
          value={batchQuery}
          onChange={(event) => setBatchQuery(event.target.value)}
          placeholder="Batch"
          className={`${filterClass} w-20 placeholder:text-faint`}
        />

        {hasAnyFilter && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-muted hover:bg-soft hover:text-ink"
          >
            <X size={12} />
            Clear
          </button>
        )}

        <div className="ml-auto flex flex-wrap items-start gap-1.5">
          <select
            aria-label="Date"
            data-testid="vouchers-date-by"
            value={dateBy}
            onChange={(event) => setDateBy(event.target.value as "made" | "sold")}
            className={filterClass}
          >
            <option value="made">Made on</option>
            <option value="sold">Sold on</option>
          </select>
          <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="end" testId="vouchers-created-period" inline />
        </div>
      </div>

      <ActiveBatchesBalance key={`balance-${side}-${agentId}`} side={side} agentId={agentId} />
      <RecentBatchesList key={`batches-${side}-${agentId}`} batches={voucherBatches.filter((b) => !b.hiddenFromAdmin)} vouchers={vouchers} holderOf={side === "agents" ? holderOf : undefined} />

      {(filter === "Used" || filter === "Expired") && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-soft/50 px-4 py-2.5 text-sm" data-testid="used-vouchers-bar">
          <span className="font-semibold text-ink">{filter === "Used" ? "Used vouchers" : "Expired vouchers"}</span>
          <InfoTip label="About these vouchers">
            Used (amber): a customer has signed in with it and it still has time left. Used up or expired (red): its time or data ran out and
            it no longer works. Only the red ones can be moved to the Trash here (kept 7 days, you can restore them there).
          </InfoTip>
          <span className="text-muted">{filteredVouchers.length} shown{filter === "Used" && finished.length > 0 ? `, ${finished.length} used up` : ""}</span>
          {finished.length > 0 && (
            confirmClearUsed ? (
              <span className="ml-auto flex items-center gap-2">
                <span className="text-xs text-ink-2">Move {finished.length} to the Trash?</span>
                <button
                  type="button"
                  data-testid="used-vouchers-clear-yes"
                  onClick={() => {
                    deleteVoucher(finished.map((v) => v.code));
                    setConfirmClearUsed(false);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Yes, move
                </button>
                <button type="button" onClick={() => setConfirmClearUsed(false)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2">
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                data-testid="used-vouchers-clear"
                onClick={() => setConfirmClearUsed(true)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-surface px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 size={13} />
                Move {finished.length} finished to Trash
              </button>
            )
          )}
        </div>
      )}

      {dateBy === "sold" && (
        <p className="mb-3 text-sm text-muted" data-testid="vouchers-sold-summary">
          <b className="text-ink">{shownVouchers.length}</b> sold{period.id === "all" ? "" : " in this period"} ·{" "}
          <b className="text-ink">{money(soldTotal)}</b>
          {paidSold.length < shownVouchers.length && ` (${shownVouchers.length - paidSold.length} free not counted)`} · click a code to see its details
        </p>
      )}

      <VouchersTable key={`list-${side}-${agentId}`} vouchers={shownVouchers} onDelete={deleteVoucher} holderOf={side === "agents" ? holderOf : undefined} />

      <GenerateVouchersModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onGenerated={(batchId) => {
          setGenerateOpen(false);
          router.push(`/dashboards/vouchers/batch/${batchId}`);
        }}
      />
    </section>
  );
}
