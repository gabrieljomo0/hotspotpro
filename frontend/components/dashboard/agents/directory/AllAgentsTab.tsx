"use client";

// The "All Agents" tab: the whole picture of your agents in one place — a few
// headline numbers (agents, today's revenue, what's owed to you, wallets and
// commission), anything waiting on your approval, and a short list of agents
// with just what you need day to day. Everything else about an agent is on
// their own page (View).

import { sourceOf } from "@/components/agent-portal/salesData";
import { saleCommission } from "@/components/dashboard/agents/commission";
import { isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import { dateTimeText } from "@/lib/dates";
import { sym } from "@/components/dashboard/shared/currency";
import { RevenuePeriodPicker } from "./RevenueFilter";
import { defaultPeriod, isPlainToday, periodError, periodLabel, salesInPeriod, type RevenuePeriod } from "./revenuePeriod";
import { useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { Ban, Banknote, Landmark, LogOut, MoreVertical, Search, Wallet, Percent } from "lucide-react";

import { useDashboard } from "../../context/DashboardContext";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import type { AgentProfile, AgentStatus } from "../../shared/types";
import { AgentActionsMenu } from "../AgentActionsMenu";
import {
  agentLedger,
  agentStats,
  agentStock,
  type AgentLedger,
  type AgentStats,
} from "../agentLedger";
import type { PeriodSales } from "./revenuePeriod";

function money(value: number) {
  return `${sym()} ${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const FILTERS: Array<"All" | AgentStatus> = ["All", "Active", "Pending", "Suspended", "Deactivated"];

function StatCard({
  id,
  label,
  value,
  icon,
  tone,
  onClick,
  active,
}: {
  id: string;
  label: string;
  value: string;
  icon: React.ReactNode;
  tone: string;
  // When given, the card is a button that filters the list below.
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-xl font-black leading-tight text-ink">{value}</p>
    </>
  );
  if (!onClick) {
    return (
      <div data-testid={id} className={`rounded-xl border px-4 py-3 ${tone}`}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      data-testid={id}
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-xl border p-4 text-left transition hover:shadow-md ${tone} ${active ? "ring-2 ring-focus" : ""}`}
    >
      {body}
    </button>
  );
}

export function AllAgentsTab({
  onEdit,
  onOpenApplications,
}: {
  onEdit: (agent: AgentProfile) => void;
  onOpenApplications: () => void;
}) {
  const {
    agents,
    approvalRequests,
    routers,
    salesVouchers: vouchers,
    voucherBatches,
    agentCollections,
    packages,
    setAgentStatus,
  } = useDashboard();

  const [statusFilter, setStatusFilter] = useState<"All" | AgentStatus>("All");
  const [period, setPeriod] = useState<RevenuePeriod>(defaultPeriod);
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const [turningOff, setTurningOff] = useState<AgentProfile | null>(null);

  // Real figures for every agent — the same numbers as on each agent's page.
  const figures = useMemo(() => {
    const priceByPackage = Object.fromEntries(
      packages.map((pkg) => [pkg.name, Number(String(pkg.price ?? "").replace(/[^0-9.]/g, "")) || 0]),
    );
    const now = new Date();
    const batchById = new Map(voucherBatches.map((b) => [b.id, b]));
    return new Map<string, { stats: AgentStats; ledger: AgentLedger; period: PeriodSales; commission: number }>(
      agents.map((agent) => {
        const stock = agentStock(agent.id, vouchers, voucherBatches);
        return [
          agent.id,
          {
            stats: agentStats(stock, voucherBatches, agent.id, priceByPackage),
            ledger: agentLedger(
              stock,
              agentCollections.filter((collection) => collection.agentId === agent.id),
              priceByPackage,
            ),
            period: salesInPeriod(stock.held, priceByPackage, period, now),
            commission: stock.held
              .filter(isPaidSale)
              .reduce((sum, v) => sum + saleCommission({ voucher: v, seller: agent.id, amount: saleAmount(v, priceByPackage), source: sourceOf(v, agent.id, batchById) }, agent.id, agent.commissionRatePercent ?? 0), 0),
          },
        ] as [string, { stats: AgentStats; ledger: AgentLedger; period: PeriodSales; commission: number }];
      }),
    );
  }, [agents, vouchers, voucherBatches, agentCollections, packages, period]);

  const all = [...figures.values()];
  const periodRevenue = all.reduce((sum, f) => sum + f.period.value, 0);
  const periodSold = all.reduce((sum, f) => sum + f.period.count, 0);
  const periodIsError = periodError(period) !== null;
  const totalOwed = all.reduce((sum, f) => sum + Math.max(0, f.ledger.balance), 0);
  const walletTotal = agents.reduce((sum, a) => sum + (a.walletBalance || 0), 0);
  const commissionTotal = all.reduce((sum, f) => sum + f.commission, 0);
  const waiting = approvalRequests.filter((r) => r.status === "Pending" || r.status === "Under Review");
  const waitingApplications = waiting.filter((r) => r.type === "New Agent").length;

  const needle = search.trim().toLowerCase();
  const visible = agents.filter((agent) => {
    if (statusFilter !== "All" && agent.status !== statusFilter) return false;
    if (!needle) return true;
    const routerName = routers.find((r) => r.ip === agent.routerIp)?.name ?? "";
    return [agent.name, agent.username, agent.email, agent.phone ?? "", agent.location ?? "", routerName]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  function openMenuFor(id: string, event: React.MouseEvent<HTMLElement>) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setMenuRect(rect);
    setOpenMenu((current) => (current === id ? null : id));
  }

  return (
    <div data-testid="all-agents-tab">
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          id="card-revenue-today"
          label={isPlainToday(period) ? "Today's Revenue" : `Revenue · ${periodLabel(period)}`}
          value={money(periodIsError ? 0 : periodRevenue)}
          tone="border-blue-200 bg-blue-50"
          icon={<Banknote size={14} className="text-blue-600" />}
        />
        <StatCard id="card-owed" label="Owed to You" value={money(totalOwed)} tone="border-amber-200 bg-amber-50" icon={<Landmark size={14} className="text-amber-600" />} />
        <StatCard id="card-wallets" label="Wallet Balances" value={money(walletTotal)} tone="border-blue-200 bg-blue-50" icon={<Wallet size={14} className="text-blue-600" />} />
        <StatCard id="card-commission" label="Commission Earned" value={money(commissionTotal)} tone="border-slate-200 bg-slate-50" icon={<Percent size={14} className="text-slate-600" />} />
      </div>

      {waiting.length > 0 && (
        <div
          data-testid="approvals-strip"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-surface px-4 py-3 text-sm text-amber-900"
        >
          <p>
            <strong>{waiting.length} request{waiting.length === 1 ? "" : "s"} need{waiting.length === 1 ? "s" : ""} your decision</strong>
            {waitingApplications > 0 && ` — ${waitingApplications} new agent application${waitingApplications === 1 ? "" : "s"}`}.
          </p>
          <div className="flex gap-2">
            {waitingApplications > 0 && (
              <button type="button" onClick={onOpenApplications} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600">
                Review applications
              </button>
            )}
            <Link href="/dashboards/agents/approvals" className="rounded-lg border border-amber-400 bg-surface px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100">
              All approvals
            </Link>
          </div>
        </div>
      )}

      {/* Two separate boxes: which agents (left) and which dates (right) */}
      <div className="mb-4 flex flex-wrap items-stretch justify-between gap-2 xl:flex-nowrap" data-testid="agents-toolbar">
        {/* Which agents: status and search */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 xl:flex-nowrap" data-testid="agents-filter-box">
          <div className="inline-flex flex-wrap rounded-lg bg-soft p-1" role="radiogroup" aria-label="Agent status">
            {FILTERS.map((status) => (
              <button
                type="button"
                key={status}
                role="radio"
                aria-checked={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  statusFilter === status ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                {status}
              </button>
            ))}
          </div>
          <span className="whitespace-nowrap rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink" data-testid="period-sold">
            {periodIsError ? 0 : periodSold} sold
          </span>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search agents"
              aria-label="Search agents"
              className="h-9 w-36 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
        </div>

        {/* Which dates: the revenue and sold figures follow it */}
        <div className="ml-auto flex items-center rounded-xl border border-primary/40 bg-tint px-2 py-2" data-testid="agents-date-box">
          <RevenuePeriodPicker period={period} onChange={setPeriod} testId="agents-period" compact />
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm" data-testid="agents-table">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-4 py-4 font-semibold">Name</th>
                <th className="px-4 py-4 font-semibold">Router</th>
                <th className="px-4 py-4 font-semibold">Access</th>
                <th className="px-4 py-4 font-semibold">Sold</th>
                <th className="px-4 py-4 font-semibold">Remaining</th>
                <th className="px-4 py-4 text-right font-semibold">Revenue <span className="block text-[10px] font-normal" data-testid="revenue-col-label">{periodLabel(period)}</span></th>
                <th className="px-4 py-4 text-right font-semibold">Owed</th>
                <th className="px-4 py-4 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-faint">
                    No agents match.
                  </td>
                </tr>
              )}
              {visible.map((agent) => {
                const f = figures.get(agent.id)!;
                const on = agent.status === "Active";
                const canToggle = !agent.isDefault && agent.status !== "Pending";
                const router = routers.find((r) => r.ip === agent.routerIp);
                const hasLedger = f.ledger.consignedSold > 0 || f.ledger.totalCollected > 0;
                // Red marks: access taken away, or logged out of every device by you.
                const blockedLabel = agent.status === "Deactivated" ? "Deactivated" : agent.status === "Suspended" ? "Suspended" : null;
                const loggedOut = !!agent.forcedLogoutAt && !(Date.parse(agent.lastLogin) + 60_000 > Date.parse(agent.forcedLogoutAt));

                return (
                  <tr
                    key={agent.id}
                    className="border-t border-line-soft hover:bg-surface"
                    style={blockedLabel ? { backgroundColor: "rgba(239, 68, 68, 0.07)" } : undefined}
                    data-testid={blockedLabel ? "agent-row-blocked" : undefined}
                  >
                    <td className="px-4 py-4">
                      <Link href={`/dashboards/agents/${agent.id}`} className="font-semibold text-ink hover:text-ink">
                        {agent.name}
                      </Link>
                      {agent.isDefault && (
                        <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">Owner</span>
                      )}
                      {blockedLabel && (
                        <span className="ml-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: "#dc2626" }} data-testid="badge-blocked">
                          <Ban size={10} />
                          {blockedLabel}
                        </span>
                      )}
                      {loggedOut && (
                        <span
                          className="ml-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                          style={{ borderColor: "#dc2626", color: "#dc2626" }}
                          title={`You logged them out of every device on ${dateTimeText(agent.forcedLogoutAt!)}`}
                          data-testid="badge-logged-out"
                        >
                          <LogOut size={10} />
                          Logged out
                        </span>
                      )}
                      <span className="block text-xs text-muted" data-testid="cell-phone">{agent.phone ?? ""}</span>
                    </td>
                    <td className="px-4 py-4 text-ink-2" data-testid="cell-router">
                      {router ? router.name.split(" (")[0] : "—"}
                    </td>
                    <td className="px-4 py-4" data-testid="cell-access">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={`Access for ${agent.name}`}
                          disabled={!canToggle}
                          title={
                            agent.isDefault
                              ? "The owner always has access"
                              : agent.status === "Pending"
                                ? "Approve their application first"
                                : on
                                  ? "Turn access off"
                                  : "Turn access on"
                          }
                          onClick={() => (on ? setTurningOff(agent) : setAgentStatus(agent.id, "Active"))}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${on ? "bg-emerald-500" : "bg-line-strong"}`}
                        >
                          <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
                        </button>
                        <span className={`text-xs font-semibold ${on ? "text-emerald-700" : agent.status === "Pending" ? "text-blue-700" : "text-faint"}`}>
                          {on ? "On" : agent.status === "Pending" ? "Awaiting approval" : "Off"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-ink-2" data-testid="cell-sold">{periodIsError ? 0 : f.period.count}</td>
                    <td className="px-4 py-4 text-ink-2" data-testid="cell-remaining">{f.stats.remaining}</td>
                    <td className="px-4 py-4 text-right font-semibold text-emerald-700" data-testid="cell-revenue">{money(periodIsError ? 0 : f.period.value)}</td>
                    <td className="px-4 py-4 text-right" data-testid="cell-owed">
                      {hasLedger ? (
                        <>
                          <span className="font-semibold text-amber-700">{money(Math.max(0, f.ledger.balance))}</span>
                          <span className="block text-[11px] text-faint">
                            {f.ledger.unsettledVouchers} voucher{f.ledger.unsettledVouchers === 1 ? "" : "s"}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-faint">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-center">
                      <button
                        type="button"
                        aria-label={`Actions for ${agent.name}`}
                        onClick={(event) => openMenuFor(agent.id, event)}
                        className="rounded-lg border border-line bg-surface p-2 text-ink-2 hover:bg-surface"
                      >
                        <MoreVertical size={15} />
                      </button>
                      {openMenu === agent.id && (
                        <AgentActionsMenu
                          agent={agent}
                          anchorRect={menuRect}
                          onClose={() => setOpenMenu(null)}
                          onEdit={() => onEdit(agent)}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>

      <ConfirmDialog
        open={turningOff !== null}
        title={turningOff ? `Turn off access for ${turningOff.name}?` : "Turn off access?"}
        subtitle={turningOff?.name}
        confirmLabel="Yes, turn access off"
        points={[
          turningOff ? `${turningOff.name} can't sign in to the agent portal any more.` : "",
          "If they try, they're told to contact admin to reactivate their access.",
          "Their vouchers, sales and collection history are all kept, and you can turn access back on any time.",
        ]}
        onCancel={() => setTurningOff(null)}
        onConfirm={() => {
          if (turningOff) setAgentStatus(turningOff.id, "Suspended");
          setTurningOff(null);
        }}
      />
    </div>
  );
}
