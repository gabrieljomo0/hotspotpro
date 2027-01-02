"use client";

// Top of the Vouchers page: title and a slim sales line, buttons on the right (same size as the Packages page) (Create
// first, then Presets, Full form, Assign, Report), and status tiles that are also the filter.

import Link from "@/components/shared/AppLink";
import { BarChart3, Bookmark, FilePlus2, Plus, Users2 } from "lucide-react";

import type { Voucher } from "../shared/types";
import { useDashboard } from "../context/DashboardContext";
import { VoucherTiles } from "./VoucherTiles";
import { usePortal } from "@/components/shared/portalView";
import { useVoucherRights } from "./voucherRights";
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
  const { onlineCodes } = useDashboard();

  const rights = useVoucherRights();
  const portal = usePortal();
  // Agents: presets with that permission; the full form (giveaways, own limits) for the business's own agent account.
  const allowed = (label: string) => !portal || (label === "Presets" ? rights.presets && rights.make : label === "Full form" ? rights.owner : label === "Report");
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
          {side === "business" && rights.make && <button
            type="button"
            data-testid="vouchers-create"
            onClick={onGenerateClick}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={16} />
            Create vouchers
          </button>}
          {ACTIONS.filter((a) => (side === "business" || a.label === "Report") && allowed(a.label)).map((action) => {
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

      <div className="mt-4">
        <VoucherTiles vouchers={vouchers} onlineCodes={onlineCodes} active={activeFilter} onPick={onFilterChange} free />
      </div>
    </div>
  );
}
