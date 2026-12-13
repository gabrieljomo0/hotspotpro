"use client";

// Top of the Vouchers page: title and a slim sales line, a toolbar of icon tiles (Create first,
// then Presets, Full form, Assign, Report), and status tiles that are also the filter.

import Link from "next/link";
import { BarChart3, Bookmark, FilePlus2, Plus, Users2 } from "lucide-react";

import type { Voucher } from "../shared/types";
import { InfoTip } from "../shared/InfoTip";

const cell = "flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-3 text-center transition sm:py-4";
const iconRing = "flex h-9 w-9 items-center justify-center rounded-full sm:h-10 sm:w-10";

const ACTIONS = [
  { href: "/dashboards/vouchers/presets", label: "Presets", hint: "Saved settings", icon: Bookmark },
  { href: "/dashboards/vouchers/create", label: "Full form", hint: "Every option", icon: FilePlus2 },
  { href: "/dashboards/vouchers/bulk-assign", label: "Assign", hint: "To customers", icon: Users2 },
  { href: "/dashboards/vouchers/tracking", label: "Report", hint: "Sales per batch", icon: BarChart3 },
];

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
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Vouchers
          <InfoTip label="About vouchers">
            Codes customers type on the login page to get online. Make them in batches, print or send them, and follow what was sold
            here.
          </InfoTip>
        </h1>
        {salesLine && <div className="mt-1 text-sm text-muted">{salesLine}</div>}
      </div>

      {/* One connected toolbar: Create first and highlighted, the other ways in beside it. */}
      <nav
        aria-label="Voucher actions"
        data-testid="voucher-actions"
        className="mt-4 grid grid-cols-5 overflow-hidden rounded-2xl border border-line bg-surface"
      >
        <button type="button" data-testid="vouchers-create" onClick={onGenerateClick} className={`${cell} bg-primary text-on-primary hover:bg-primary-hover`}>
          <span className={`${iconRing} bg-black/10`}>
            <Plus size={20} strokeWidth={2.5} />
          </span>
          <span className="text-xs font-black sm:text-sm">Create</span>
          <span className="hidden text-[11px] opacity-80 sm:block">New batch</span>
        </button>
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link key={action.href} href={action.href} className={`${cell} border-l border-line text-ink hover:bg-soft`}>
              <span className={`${iconRing} bg-tint text-ink-2`}>
                <Icon size={18} />
              </span>
              <span className="text-xs font-bold sm:text-sm">{action.label}</span>
              <span className="hidden text-[11px] text-muted sm:block">{action.hint}</span>
            </Link>
          );
        })}
      </nav>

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
