"use client";

// Top of the Vouchers page: title, one main button (Create vouchers) with the other ways in as
// small buttons, a slim sales line, and status tiles that are also the filter.

import Link from "next/link";
import { BarChart3, Bookmark, FilePlus2, Plus, Users2 } from "lucide-react";

import type { Voucher } from "../shared/types";
import { InfoTip } from "../shared/InfoTip";

const smallButton =
  "inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink-2 transition hover:border-line-strong hover:bg-soft";

export function VouchersHeader({
  vouchers,
  activeFilter,
  onFilterChange,
  onGenerateClick,
  salesLine,
}: {
  vouchers: Voucher[];
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  onGenerateClick: () => void;
  /** Short sales summary shown under the title. */
  salesLine?: React.ReactNode;
}) {
  const count = (test: (v: Voucher) => boolean) => vouchers.filter(test).length;

  const tiles: { key: string; label: string; short?: string; count: number; dot: string }[] = [
    { key: "All", label: "All", count: vouchers.length, dot: "var(--hp-ink-2)" },
    { key: "Available", label: "Available", count: count((v) => v.status === "Available"), dot: "#16a34a" },
    { key: "Online", label: "Sold online", short: "Online", count: count((v) => v.saleType === "Online" && v.status === "Used"), dot: "#2563eb" },
    { key: "Walk-in", label: "Sold walk-in", short: "Walk-in", count: count((v) => v.saleType === "Counter Sale" && v.status === "Used"), dot: "#7c3aed" },
    { key: "Expired", label: "Expired", count: count((v) => v.status === "Expired"), dot: "#dc2626" },
    { key: "Free Trial", label: "Free trial", short: "Trial", count: count((v) => v.saleType === "Free Trial"), dot: "#0891b2" },
    { key: "Giveaway", label: "Giveaway", short: "Gift", count: count((v) => v.saleType === "Giveaway"), dot: "#d97706" },
  ];

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
            Vouchers
            <InfoTip label="About vouchers">
              Codes customers type on the login page to get online. Make them in batches, print or send them, and follow what was
              sold here.
            </InfoTip>
          </h1>
          {salesLine && <div className="mt-1 text-sm text-muted">{salesLine}</div>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="vouchers-create"
            onClick={onGenerateClick}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary shadow-sm transition hover:bg-primary-hover"
          >
            <Plus size={17} />
            Create vouchers
          </button>
          <Link href="/dashboards/vouchers/presets" className={smallButton} title="Make vouchers from a saved preset">
            <Bookmark size={15} />
            Presets
          </Link>
          <Link href="/dashboards/vouchers/create" className={smallButton} title="Make vouchers on a full page">
            <FilePlus2 size={15} />
            Full form
          </Link>
          <Link href="/dashboards/vouchers/bulk-assign" className={smallButton} title="Give vouchers to customers">
            <Users2 size={15} />
            Assign
          </Link>
          <Link href="/dashboards/vouchers/tracking" className={smallButton} title="Used, available, expired and revenue per batch">
            <BarChart3 size={15} />
            Report
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-4 gap-1.5 sm:gap-2 lg:grid-cols-7" data-testid="voucher-filters">
        {tiles.map((tile) => {
          const active = activeFilter === tile.key;
          return (
            <button
              type="button"
              key={tile.key}
              onClick={() => onFilterChange(tile.key)}
              aria-pressed={active}
              title={tile.label}
              data-testid={`voucher-filter-${tile.key.toLowerCase().replace(" ", "-")}`}
              className={`min-w-0 rounded-xl border px-2 py-2 text-left transition sm:px-3 sm:py-2.5 ${
                active ? "border-focus bg-surface shadow-sm ring-1 ring-focus" : "border-line bg-surface hover:border-line-strong"
              }`}
            >
              <span className="flex min-w-0 items-center gap-1 text-[11px] font-semibold text-muted sm:gap-1.5 sm:text-xs">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tile.dot }} />
                <span className="truncate sm:hidden">{tile.short ?? tile.label}</span>
                <span className="hidden truncate sm:inline">{tile.label}</span>
              </span>
              <span className="mt-0.5 block text-xl font-black tabular-nums text-ink sm:text-2xl">{tile.count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
