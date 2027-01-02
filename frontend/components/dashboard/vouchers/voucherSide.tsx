"use client";

// The two sides of the Vouchers pages: the business's own vouchers, and those of the agents (made by them, or given to
// them). One side is open at a time (?side=agents&agent=…), so a list, a tick or a print never mixes them.

import { useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useRouter } from "@/components/shared/useAppRouter";
import { agentsOf, sidePart, type VoucherSide } from "../agents/agentOwns";
import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";

export const agentVouchersHref = (agentId = "") => `/dashboards/vouchers?side=agents${agentId ? `&agent=${encodeURIComponent(agentId)}` : ""}`;

/** Whose voucher it is, by name; "" for the business's own. */
export function useHolderName() {
  const { agents, voucherBatches } = useDashboard();
  const portal = usePortal();
  return useMemo(() => {
    // In an agent's own dashboard every voucher is theirs: nothing to name.
    if (portal) return { nameOf: () => "", holderOf: () => "", holders: () => [] as string[] };
    const byId = new Map(voucherBatches.map((b) => [b.id, b]));
    const names = new Map(agents.map((a) => [a.id, a.isDefault ? `${a.name}, agent portal` : a.name]));
    const nameOf = (id: string) => names.get(id) ?? "Removed agent";
    return { nameOf, holderOf: (v: Voucher | undefined) => agentsOf(v, byId).map(nameOf).join(", "), holders: (v: Voucher | undefined) => agentsOf(v, byId) };
  }, [agents, voucherBatches, portal]);
}

export function useVoucherSide() {
  const { vouchers, voucherBatches } = useDashboard();
  const portal = usePortal();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const side: VoucherSide = !portal && params.get("side") === "agents" ? "agents" : "business";
  const agentId = side === "agents" ? params.get("agent") ?? "" : "";
  // An agent's own dashboard has one side: their vouchers.
  const business = useMemo(() => (portal ? { vouchers, batches: voucherBatches } : sidePart(vouchers, voucherBatches, "business")), [vouchers, voucherBatches, portal]);
  const agents = useMemo(() => sidePart(vouchers, voucherBatches, "agents"), [vouchers, voucherBatches]);
  const one = useMemo(() => (agentId ? sidePart(vouchers, voucherBatches, "agents", agentId) : agents), [vouchers, voucherBatches, agentId, agents]);
  const shown = side === "business" ? business : one;
  const open = (to: VoucherSide, agent = "") => router.replace(to === "business" ? path : `${path}?side=agents${agent ? `&agent=${encodeURIComponent(agent)}` : ""}`, { scroll: false });
  return { side, agentId, ...shown, allAgents: agents, counts: { business: business.vouchers.length, agents: agents.vouchers.length }, open };
}

export function SideSwitch({ side, counts, onOpen }: { side: VoucherSide; counts: Record<VoucherSide, number>; onOpen: (side: VoucherSide) => void }) {
  if (usePortal()) return null;
  return (
    <div role="tablist" aria-label="Whose vouchers" className="mb-4 inline-flex rounded-xl border border-line bg-soft p-1" data-testid="voucher-side">
      {([["business", "Business vouchers"], ["agents", "Agent vouchers"]] as const).map(([id, label]) => (
        <button
          key={id} type="button" role="tab" aria-selected={side === id} data-testid={`voucher-side-${id}`} onClick={() => { if (side !== id) onOpen(id); }}
          className={`rounded-lg px-4 py-2 text-sm font-bold ${side === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {label} <span className="ml-1 text-xs font-semibold text-muted">{counts[id].toLocaleString("en-US")}</span>
        </button>
      ))}
    </div>
  );
}
