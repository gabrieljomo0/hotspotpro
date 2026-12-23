"use client";

import { forEachCustomer } from "@/components/dashboard/active-users/bulk";
import { use, useState, type MouseEvent } from "react";
import Link from "next/link";
import { Activity, Ban, Clock, PauseCircle, Search, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { getAgentUsers, getAgentVouchers } from "@/components/agent-portal/realData";
import { isUsedUp } from "@/components/dashboard/vouchers/usedUp";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";
import { getUserId } from "@/components/dashboard/active-users/userLinks";
import { connectionStatus } from "@/components/dashboard/active-users/sessionInsights";
import { ActiveUserActionsMenu } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import {
  AgentUserRoutes,
  hasFullUserControl,
  useUserRoutes,
} from "@/components/dashboard/active-users/userRoutes";
import type { AgentProfile } from "@/components/dashboard/shared/types";

// The row of lists on top, as on the business Users pages (Active, In use, Inactive, Expired, Blocked),
// counted from the agent's own customers and vouchers. A tile filters the page; click it again for all.
type ListKey = "active" | "inUse" | "inactive" | "expired" | "blocked";
const LISTS: { key: ListKey; label: string; icon: typeof Activity; tone: string }[] = [
  { key: "active", label: "Active", icon: Activity, tone: "text-emerald-600 bg-emerald-50" },
  { key: "inUse", label: "In use", icon: Wifi, tone: "text-sky-600 bg-sky-50" },
  { key: "inactive", label: "Inactive", icon: PauseCircle, tone: "text-amber-600 bg-amber-50" },
  { key: "expired", label: "Expired", icon: Clock, tone: "text-slate-600 bg-slate-100" },
  { key: "blocked", label: "Blocked", icon: Ban, tone: "text-red-600 bg-red-50" },
];

type StatusFilter = "All" | "Online" | "Offline" | "Paused" | "Disconnected" | "Blocked";
type BulkAction = "extend" | "topup" | "pause" | "disconnect" | "block" | "delete";

const BULK_ACTIONS: Array<{ key: BulkAction; label: string }> = [
  { key: "extend", label: "Extend access by…" },
  { key: "topup", label: "Top up data by…" },
  { key: "pause", label: "Pause / Resume" },
  { key: "disconnect", label: "Disconnect / Reconnect" },
  { key: "block", label: "Block / Unblock" },
  { key: "delete", label: "Delete selected" },
];

// Same status colours as the business Active Users table.
const STATUS_COLOR: Record<string, { text: string; dot: string }> = {
  Online: { text: "text-emerald-600", dot: "bg-emerald-500" },
  Offline: { text: "text-slate-500", dot: "bg-slate-400" },
  Paused: { text: "text-amber-600", dot: "bg-amber-500" },
  Disconnected: { text: "text-slate-500", dot: "bg-slate-400" },
  Blocked: { text: "text-red-600", dot: "bg-red-500" },
};

// The admin's Active Users table, trimmed down. What shows up (columns,
// the Actions menu, bulk actions) follows the agent's permissions; with full
// control over users it is everything the admin has.
function AgentUsersTable({ agent }: { agent: AgentProfile }) {
  const routes = useUserRoutes();
  const showCodes = useShowVoucherCodes();
  const {
    users,
    vouchers,
    voucherBatches,
    getConnectionState,
    openUserAction,
    openUserActions,
    closeAllActionMenus,
    togglePauseUser,
    toggleDisconnectUser,
    toggleBlockUser,
    deleteUser,
    topUpUserData,
    extendUserAccess,
    showToast,
  } = useDashboard();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [packageFilter, setPackageFilter] = useState("All");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<BulkAction>("extend");
  const [extendAmount, setExtendAmount] = useState("1");
  const [extendUnit, setExtendUnit] = useState("Hours");
  const [topUpAmount, setTopUpAmount] = useState("1");
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const [list, setList] = useState<ListKey | null>(null);
  // On by default (every new agent has it, and agents made before it existed have no setting);
  // the admin can switch it off per agent: Agents -> Permissions -> "See the Active / In use … row".
  const canSeeLists = agent.permissions["users.viewLists"] !== "Denied";

  const full = hasFullUserControl(agent);
  // Session details (time and data) show by default, as on the agent home; off only when the admin
  // has switched off both "View own KPIs" and "View live sessions".
  const canSeeSessions =
    agent.permissions["users.viewSessions"] === "Allowed" || agent.permissions["dashboard.viewOwnKpis"] !== "Denied";
  const hasActions = routes.can("extend-access") || routes.can("pause") || routes.can("block") || routes.can("details");

  // Only the agent's own customers: signed in with one of this agent's vouchers.
  const scoped = getAgentUsers(users, vouchers, voucherBatches, agent);
  const statusOf = (userId: string) => connectionStatus(getConnectionState(userId));
  const onlineCount = scoped.filter((u) => statusOf(getUserId(u)) === "Online").length;

  // Same rules as the business Users row.
  const inList = (u: (typeof scoped)[number], key: ListKey | null) => {
    if (!key || key === "inUse" || key === "expired") return true;
    const st = getConnectionState(getUserId(u));
    if (key === "active") return !st.paused && !st.blocked && u.status !== "Offline";
    if (key === "inactive") return st.paused || (!st.blocked && u.status === "Offline");
    return st.blocked;
  };
  const myVouchers = getAgentVouchers(vouchers, voucherBatches, agent);
  const inUseVouchers = myVouchers.filter((v) => v.activatedAtMs && !isUsedUp(v));
  const expiredVouchers = myVouchers.filter((v) => isUsedUp(v));
  const listCount: Record<ListKey, number> = {
    active: scoped.filter((u) => inList(u, "active")).length,
    inUse: inUseVouchers.length,
    inactive: scoped.filter((u) => inList(u, "inactive")).length,
    expired: expiredVouchers.length,
    blocked: scoped.filter((u) => inList(u, "blocked")).length,
  };
  const voucherList = list === "inUse" ? inUseVouchers : list === "expired" ? expiredVouchers : null;
  const phoneOf = new Map(scoped.map((u) => [u.voucherUsername.trim().toLowerCase(), u.phone]));

  const visible = scoped.filter((u) => {
    const id = getUserId(u);
    if (!inList(u, list)) return false;
    if (statusFilter !== "All" && statusOf(id) !== statusFilter) return false;
    if (packageFilter !== "All" && u.package !== packageFilter) return false;
    if (!query) return true;
    const q = query.toLowerCase();
    return id.toLowerCase().includes(q) || u.voucherUsername.toLowerCase().includes(q) || (u.macAddress ?? "").toLowerCase().includes(q);
  });
  const packageNames = Array.from(new Set(scoped.map((u) => u.package)));

  const visibleIds = visible.map(getUserId);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  async function applyBulk() {
    if (selectedIds.length === 0) return;
    if (bulkAction === "extend") {
      const amount = Number(extendAmount);
      if (!amount || amount <= 0) return showToast("Enter a valid amount to extend access by.");
      setSelectedIds([]);
      const { done, note } = await forEachCustomer(selectedIds, (id) => extendUserAccess(id, `${amount} ${extendUnit}`));
      showToast(`Extended access by ${amount} ${extendUnit} for ${done} user(s).${note}`);
    } else if (bulkAction === "topup") {
      const amount = Number(topUpAmount);
      if (!amount || amount <= 0) return showToast("Enter a valid amount of data to top up by.");
      setSelectedIds([]);
      const { done, note } = await forEachCustomer(selectedIds, (id) => topUpUserData(id, amount));
      showToast(`Topped up ${amount} GB of data for ${done} user(s).${note}`);
    } else {
      setSelectedIds([]);
      const { done, note } = await forEachCustomer(selectedIds, (id) =>
        bulkAction === "pause" ? togglePauseUser(id) : bulkAction === "disconnect" ? toggleDisconnectUser(id) : bulkAction === "block" ? toggleBlockUser(id) : deleteUser(id),
      );
      showToast(`${BULK_ACTIONS.find((a) => a.key === bulkAction)?.label} applied to ${done} user(s).${note}`);
    }
  }

  function openMenu(userId: string, event: React.MouseEvent<HTMLElement>) {
    setMenuRect((event.currentTarget as HTMLElement).getBoundingClientRect());
    openUserActions(userId);
  }

  const selectClass = "h-9 rounded-lg border border-line bg-surface px-3 text-xs outline-none focus:border-focus";

  const tiles = canSeeLists && (
    <nav className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Customer lists" data-testid="agent-users-nav">
      {LISTS.map((t) => {
        const Icon = t.icon;
        const on = list === t.key;
        return (
          <button
            key={t.key}
            type="button"
            aria-pressed={on}
            data-testid={`agent-users-nav-${t.key}`}
            onClick={() => setList(on ? null : t.key)}
            className={`flex items-center gap-3 rounded-2xl border bg-surface px-3 py-2.5 text-left transition ${on ? "border-focus ring-1 ring-focus" : "border-line hover:border-line-strong"}`}
          >
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${t.tone}`}>
              <Icon size={17} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-muted">{t.label}</span>
              <span className="block text-lg font-black leading-tight tabular-nums text-ink">{listCount[t.key]}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );

  // In use / Expired are vouchers (some never show up as a customer row), like the business pages.
  if (voucherList) {
    return (
      <>
        {tiles}
        <article data-testid="agent-voucher-list" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h3 className="text-base font-bold">
              {list === "inUse" ? "Vouchers in use" : "Expired vouchers"} ({voucherList.length})
            </h3>
            <button type="button" onClick={() => setList(null)} className="h-9 rounded-lg border border-line px-3 text-xs font-semibold text-muted hover:bg-soft">
              Show all customers
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-soft-2 text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Voucher</th>
                  <th className="px-3 py-3 font-semibold">Package</th>
                  <th className="px-3 py-3 font-semibold">Phone Number</th>
                  <th className="px-3 py-3 font-semibold">First login</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {voucherList.map((v) => (
                  <tr key={v.code} className="border-t hover:bg-soft">
                    <td className="px-4 py-3 font-mono font-semibold">{showCodes ? v.code : maskCode(v.code)}</td>
                    <td className="px-3 py-3">{v.packageName}</td>
                    <td className="px-3 py-3">{phoneOf.get(v.code.trim().toLowerCase()) || v.redeemerPhone || "—"}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {v.activatedAtMs ? new Date(v.activatedAtMs).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}
                    </td>
                    <td className="px-3 py-3">{list === "inUse" ? "In use" : "Expired"}</td>
                  </tr>
                ))}
                {voucherList.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-faint">
                      {list === "inUse" ? "None of your vouchers are in use right now." : "None of your vouchers have expired."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      </>
    );
  }

  return (
    <>
    {tiles}
    <article
      data-testid="agent-users-card"
      className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h3 className="text-base font-bold">Active Users ({scoped.length})</h3>
      </div>

      {/* The tile row above already counts these; the line shows only when the tiles are switched off. */}
      {!canSeeLists && (
      <div className="flex items-center gap-4 border-b border-line-soft px-5 py-3 text-xs">
        <span data-testid="users-online" className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {onlineCount} Online
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
          <span className="h-2 w-2 rounded-full bg-slate-400" />
          {scoped.length - onlineCount} Offline
        </span>
        <span className="text-faint">= {scoped.length} total</span>
      </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-5 py-3">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            data-testid="users-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search phone or username..."
            className="h-9 w-56 rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-xs outline-none focus:border-focus"
          />
        </div>
        <select
          data-testid="users-status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          className={selectClass}
        >
          {(["All", "Online", "Offline", "Paused", "Disconnected", "Blocked"] as StatusFilter[]).map((option) => (
            <option key={option} value={option}>
              {option === "All" ? "All statuses" : option}
            </option>
          ))}
        </select>
        <select
          data-testid="users-package"
          value={packageFilter}
          onChange={(event) => setPackageFilter(event.target.value)}
          className={selectClass}
        >
          <option value="All">All packages</option>
          {packageNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {(query || statusFilter !== "All" || packageFilter !== "All" || list) && (
          <button
            type="button"
            onClick={() => {
              setList(null);
              setQuery("");
              setStatusFilter("All");
              setPackageFilter("All");
            }}
            className="h-9 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-muted hover:bg-soft"
          >
            Clear filters
          </button>
        )}
        <span className="text-xs text-faint">
          Showing {visible.length} of {scoped.length}
        </span>
      </div>

      {full && selectedIds.length > 0 && (
        <div data-testid="users-bulk-bar" className="flex flex-wrap items-center gap-3 border-b bg-soft px-5 py-3">
          <strong className="text-sm text-ink">{selectedIds.length} user(s) selected</strong>
          <select
            data-testid="users-bulk-action"
            value={bulkAction}
            onChange={(event) => setBulkAction(event.target.value as BulkAction)}
            className="h-9 rounded-lg border border-line-strong bg-surface px-3 text-xs outline-none focus:border-focus"
          >
            {BULK_ACTIONS.map((action) => (
              <option key={action.key} value={action.key}>
                {action.label}
              </option>
            ))}
          </select>
          {bulkAction === "extend" && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                value={extendAmount}
                onChange={(event) => setExtendAmount(event.target.value)}
                className="h-9 w-16 rounded-lg border border-line-strong bg-surface px-2 text-xs outline-none focus:border-focus"
              />
              <select
                value={extendUnit}
                onChange={(event) => setExtendUnit(event.target.value)}
                className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-xs outline-none focus:border-focus"
              >
                {["Minutes", "Hours", "Days"].map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
          )}
          {bulkAction === "topup" && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={topUpAmount}
                onChange={(event) => setTopUpAmount(event.target.value)}
                className="h-9 w-16 rounded-lg border border-line-strong bg-surface px-2 text-xs outline-none focus:border-focus"
              />
              <span className="text-xs font-semibold text-ink">GB</span>
            </div>
          )}
          <button
            type="button"
            data-testid="users-bulk-apply"
            onClick={applyBulk}
            className="h-9 rounded-lg bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-hover"
          >
            Apply Action
          </button>
          <button type="button" onClick={() => setSelectedIds([])} className="ml-auto text-xs font-semibold text-ink hover:underline">
            Clear selection
          </button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-left text-xs">
          <thead className="bg-soft-2 text-muted">
            <tr>
              {full && (
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    data-testid="users-select-all"
                    checked={allSelected}
                    onChange={() =>
                      setSelectedIds((current) =>
                        allSelected ? current.filter((id) => !visibleIds.includes(id)) : [...new Set([...current, ...visibleIds])],
                      )
                    }
                    aria-label="Select all visible users"
                  />
                </th>
              )}
              <th className="px-4 py-3 font-semibold">Phone Number</th>
              <th className="px-3 py-3 font-semibold">Package</th>
              <th className="px-3 py-3 font-semibold">Access Type</th>
              <th className="px-3 py-3 font-semibold">Voucher Username</th>
              {canSeeSessions && <th className="px-3 py-3 font-semibold">Duration</th>}
              {canSeeSessions && <th className="px-3 py-3 font-semibold">Time Spent</th>}
              {canSeeSessions && <th className="px-3 py-3 font-semibold">Time Left</th>}
              {canSeeSessions && <th className="px-3 py-3 font-semibold">Data Used</th>}
              {canSeeSessions && <th className="px-3 py-3 font-semibold">Data Left</th>}
              {canSeeSessions && <th className="px-3 py-3 font-semibold">Expires At</th>}
              <th className="px-3 py-3 font-semibold">Status</th>
              {hasActions && <th className="px-3 py-3 text-center font-semibold">Actions</th>}
            </tr>
          </thead>
          <tbody data-testid="users-rows">
            {visible.map((u) => {
              const id = getUserId(u);
              const status = statusOf(id);
              const color = STATUS_COLOR[status] ?? STATUS_COLOR.Disconnected;
              return (
                <tr
                  key={u.voucherUsername}
                  data-testid="users-row"
                  className={`border-t hover:bg-soft ${selectedIds.includes(id) ? "bg-soft" : ""}`}
                >
                  {full && (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(id)}
                        onChange={() =>
                          setSelectedIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))
                        }
                        aria-label={`Select ${id}`}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 font-semibold">
                    <Link href={routes.href(id, "details")} data-testid="users-open" className="text-ink hover:text-ink hover:underline">
                      {u.phone || <span className="font-normal text-faint">Not provided</span>}
                    </Link>
                  </td>
                  <td className="px-3 py-3">{u.package}</td>
                  <td className="px-3 py-3">{u.accessType || "—"}</td>
                  <td className="px-3 py-3 font-mono font-semibold">{showCodes ? u.voucherUsername : maskCode(u.voucherUsername)}</td>
                  {canSeeSessions && <td className="px-3 py-3">{u.duration || "—"}</td>}
                  {canSeeSessions && <td className="px-3 py-3">{u.timeSpent || "—"}</td>}
                  {canSeeSessions && <td className="px-3 py-3">{u.timeLeft}</td>}
                  {canSeeSessions && <td className="px-3 py-3">{u.dataUsed}</td>}
                  {canSeeSessions && <td className="px-3 py-3 font-semibold text-ink">{u.dataLeft}</td>}
                  {canSeeSessions && <td className="px-3 py-3 whitespace-nowrap">{u.expiresAt}</td>}
                  <td className="px-3 py-3">
                    <span className={`inline-flex items-center gap-2 font-semibold ${color.text}`}>
                      <span className={`h-2 w-2 rounded-full ${color.dot}`} />
                      {status}
                    </span>
                  </td>
                  {hasActions && (
                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        data-testid="users-actions"
                        onClick={(event) => openMenu(id, event)}
                        className="rounded-lg bg-soft px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft"
                      >
                        Actions
                      </button>
                      {openUserAction === id && (
                        <ActiveUserActionsMenu userId={id} anchorRect={menuRect} onClose={closeAllActionMenus} />
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={14} className="px-5 py-10 text-center text-faint">
                  {scoped.length === 0 ? "No customers yet. They show here once someone signs in with one of your vouchers." : "No users match this filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </article>
    </>
  );
}

export default function AgentUsersPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="users.view"
      featureLabel="Active Users"
      render={(agent) => (
        <section>
          <div className="mb-5">
            <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Active Users</h1>
            <p className="mt-2 text-sm text-muted md:text-base">
              Customers who signed in with your vouchers. Click Actions on any row to manage a session.
              {hasFullUserControl(agent) ? " You have full control — the same tools as the admin." : ""}
            </p>
          </div>
          <AgentUserRoutes agent={agent}>
            <AgentUsersTable agent={agent} />
          </AgentUserRoutes>
        </section>
      )}
    />
  );
}
