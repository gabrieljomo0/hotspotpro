"use client";

import { sidePart } from "../agents/agentOwns";
import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { agentVouchersHref } from "../vouchers/voucherSide";
import { Ticket } from "lucide-react";

import { wasUsed } from "../shared/sale";
import { StatCard } from "./StatCard";
import { useDashboardScope } from "./useDashboardScope";

export function TotalVouchersStatCard() {
  // The vouchers inside the dashboard filter (everything, by default).
  const { vouchers: scoped, scope, resolved } = useDashboardScope();
  const { voucherBatches } = useDashboard();
  // Like the Vouchers page: the business's own, unless an agent is chosen above.
  const agent = resolved.isAdminDirect ? null : scope.agentId;
  const portal = usePortal();
  const vouchers = portal || agent ? scoped : sidePart(scoped, voucherBatches, "business").vouchers;

  const availableCount = vouchers.filter((v) => v.status === "Available").length;
  const usedCount = vouchers.filter(wasUsed).length;

  return (
    <StatCard href={agent ? agentVouchersHref(agent) : "/dashboards/vouchers"} icon={Ticket} label="Total Vouchers" value={vouchers.length} tint="bg-soft">
      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        {availableCount} Available
      </span>
      <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        {usedCount} Used
      </span>
    </StatCard>
  );
}
