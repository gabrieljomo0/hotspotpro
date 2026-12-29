"use client";

// Top of the Vouchers page: title and a slim sales line, buttons on the right (same size as the Packages page) (Create
// first, then Presets, Full form, Assign, Report), and status tiles that are also the filter.

import { isPaidSale } from "@/components/dashboard/shared/sale";
import Link from "next/link";
import { BarChart3, Bookmark, FilePlus2, Plus, Users2 } from "lucide-react";

import type { Voucher } from "../shared/types";
import { isUsedUp, VOUCHER_COLOR, wasUsed } from "./usedUp";
import { InfoTip } from "../shared/InfoTip";
import { ConnectedAgentBanner } from "../agents/ConnectedAgentBanner";

const smallButton =
  "inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft";

const ACTIONS = [
  { href: "/dashboards/vouchers/presets", label: "Presets", hint: "Make vouchers from a saved preset", icon: Bookmark },
  { href: "/dashboards/vouchers/create", label: "Full form", hint: "Make vouchers on a full page", icon: FilePlus2 },
  { href: "/dashboards/vouchers/bulk-assign", label: "Assign", hint: "Give vouchers to customers", icon: Users2 },
  { href: "/dashboards/vouchers/tracking", label: "Report", hint: "Used, available, expired and revenue per batch", icon: BarChart3 },
];

export function VouchersHeader({
  side = "business",
  sideSwitch,
  agentSales,
  vouchers,
  activeFilter,
  onFilterChange,
  onGenerateClick,
  salesLine,
  periodPicker,
}: {
  /** Agent vouchers: made by the agents, so nothing is created or assigned from there. */
  side?: "business" | "agents";
  sideSwitch?: React.ReactNode;
  agentSales?: React.ReactNode;
  vouchers: Voucher[];
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  onGenerateClick: () => void;
  /** Short sales summary shown under the title. */
  salesLine?: React.ReactNode;
  /** Day / Week / Month / Year / Custom / All time picker, shown top right. */
  periodPicker?: React.ReactNode;
}) {
  const count = (test: (v: Voucher) => boolean) => vouchers.filter(test).length;

  const tiles: { key: string; label: string; short?: string; count: number; dot: string }[] = [
    { key: "All", label: "All", count: vouchers.length, dot: "var(--hp-ink-2)" },
    { key: "Available", label: "Available", count: count((v) => v.status === "Available"), dot: VOUCHER_COLOR.available },
    { key: "Online", label: "Sold online", short: "Online", count: count((v) => isPaidSale(v) && v.saleType === "Online"), dot: "#2563eb" },
    { key: "Walk-in", label: "Sold walk-in", short: "Walk-in", count: count((v) => isPaidSale(v) && v.saleType !== "Online"), dot: "#7c3aed" },
    { key: "Used", label: "Used", count: count(wasUsed), dot: VOUCHER_COLOR.used },
    { key: "Expired", label: "Expired", count: count((v) => isUsedUp(v)), dot: VOUCHER_COLOR.finished },
    { key: "Free Trial", label: "Free trial", short: "Trial", count: count((v) => v.saleType === "Free Trial"), dot: "#0891b2" },
    { key: "Giveaway", label: "Giveaway", short: "Gift", count: count((v) => v.saleType === "Giveaway"), dot: "#db2777" },
  ];

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-1">
          <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
            Vouchers
            <InfoTip label="About vouchers">
              Codes customers type on the login page to get online. Make them in batches, print or send them, and follow what was
              sold here.
            </InfoTip>
          </h1>
          {salesLine && <div className="text-sm text-muted">{salesLine}</div>}
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <ConnectedAgentBanner className="" />
          {periodPicker}
          <div className="flex flex-wrap items-center gap-2 sm:justify-end" data-testid="voucher-actions">
          {side === "business" && <button
            type="button"
            data-testid="vouchers-create"
            onClick={onGenerateClick}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={16} />
            Create vouchers
          </button>}
          {ACTIONS.filter((a) => side === "business" || a.label === "Report").map((action) => {
            const Icon = action.icon;
            return (
              <Link key={action.href} href={side === "agents" ? `${action.href}?side=agents` : action.href} title={action.hint} className={smallButton}>
                <Icon size={16} />
                {action.label}
              </Link>
            );
          })}
          </div>
        </div>
      </div>

      {sideSwitch && <div className="mt-4">{sideSwitch}</div>}
      {agentSales}

      <div className="mt-4 grid grid-cols-4 gap-1.5 sm:gap-2 lg:grid-cols-8" data-testid="voucher-filters">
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
