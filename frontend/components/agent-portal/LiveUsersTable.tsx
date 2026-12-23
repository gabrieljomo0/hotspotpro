// The "Active Users" card on the agent dashboard: laid out like the business dashboard's
// (online / offline counts, then the table), with real rows from this agent's router only.
// Block / Disconnect open the same action pages as the agent's Active Users page.
"use client";

import { useState } from "react";
import Link from "next/link";
import { Maximize2, Search } from "lucide-react";

import type { ActiveUser } from "../dashboard/data/dashboard-data";
import type { AgentProfile } from "../dashboard/shared/types";
import { getUserId } from "../dashboard/active-users/userLinks";
import { connectionStatus } from "../dashboard/active-users/sessionInsights";
import { maskCode, useShowVoucherCodes } from "./codeVisibility";
import { useDashboard } from "../dashboard/context/DashboardContext";

export function LiveUsersTable({
  scopedUsers,
  agent,
}: {
  scopedUsers: ActiveUser[];
  agent: AgentProfile;
}) {
  const [query, setQuery] = useState("");
  const { getConnectionState } = useDashboard();
  const showCodes = useShowVoucherCodes();
  const canBlock = agent.permissions["users.block"] === "Allowed";
  const canDisconnect =
    agent.permissions["users.terminateOther"] === "Allowed" ||
    agent.permissions["users.terminateOwn"] === "Allowed";

  const withStatus = scopedUsers.map((user) => {
    const id = getUserId(user);
    const status = connectionStatus(getConnectionState(id));
    return { user, id, status };
  });

  const onlineCount = withStatus.filter((row) => row.status === "Online").length;

  const visible = withStatus.filter(({ user, id }) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      user.phone.toLowerCase().includes(q) ||
      id.toLowerCase().includes(q) ||
      (user.macAddress ?? "").toLowerCase().includes(q) ||
      user.voucherUsername.toLowerCase().includes(q)
    );
  });

  function actionHref(userId: string, action: "disconnect" | "block") {
    return `/agent-portal/${agent.id}/users/${encodeURIComponent(userId)}/${action}`;
  }

  const offlineCount = withStatus.length - onlineCount;
  const usersHref = `/agent-portal/${agent.id}/users`;
  const showActions = canBlock || canDisconnect;
  const dot = (status: string) =>
    status === "Online" ? "bg-emerald-500" : status === "Paused" ? "bg-amber-500" : status === "Blocked" ? "bg-red-500" : "bg-slate-400";
  const tone = (status: string) =>
    status === "Online" ? "text-emerald-600" : status === "Paused" ? "text-amber-600" : status === "Blocked" ? "text-red-600" : "text-slate-500";

  return (
    <article data-testid="agent-active-users" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <Link href={usersHref} className="group flex items-center gap-2">
          <h3 className="text-base font-bold">Active Users ({withStatus.length})</h3>
          <Maximize2 size={14} className="text-faint group-hover:text-ink" />
        </Link>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search phone, code or MAC..."
              className="h-9 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-xs outline-none focus:border-focus"
            />
          </div>
          <Link href={usersHref} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:bg-soft">
            View all
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-4 border-b border-line-soft px-5 py-3 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {onlineCount} Online
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
          <span className="h-2 w-2 rounded-full bg-slate-400" />
          {offlineCount} Offline
        </span>
        <span className="text-faint">= {withStatus.length} total</span>
      </div>

      <div className="max-h-[440px] overflow-auto">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="sticky top-0 z-10 bg-surface text-muted">
            <tr>
              <th className="px-4 py-4 font-semibold">Phone Number</th>
              <th className="px-3 py-4 font-semibold">Package</th>
              <th className="px-3 py-4 font-semibold">Voucher</th>
              <th className="px-3 py-4 font-semibold">Device</th>
              <th className="px-3 py-4 font-semibold">Time Left</th>
              <th className="px-3 py-4 font-semibold">Data Used</th>
              <th className="px-3 py-4 font-semibold">Data Left</th>
              <th className="px-3 py-4 font-semibold">Status</th>
              {showActions && <th className="px-3 py-4 text-center font-semibold">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ user, id, status }) => (
              <tr key={id} className="border-t border-line-soft transition hover:bg-soft">
                <td className="px-4 py-4 font-semibold">
                  <Link href={`/agent-portal/${agent.id}/users/${encodeURIComponent(id)}`} className="hover:underline">
                    {user.phone || <span className="font-normal text-faint">Not provided</span>}
                  </Link>
                </td>
                <td className="px-3 py-4">{user.package}</td>
                <td className="px-3 py-4 font-mono font-semibold">{showCodes ? user.voucherUsername || id : maskCode(user.voucherUsername || id)}</td>
                <td className="px-3 py-4">{user.deviceType ?? "—"}</td>
                <td className="px-3 py-4">
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-700">{user.timeLeft}</span>
                </td>
                <td className="px-3 py-4">{user.dataUsed}</td>
                <td className="px-3 py-4 font-semibold text-ink">{user.dataLeft}</td>
                <td className="px-3 py-4">
                  <span className={`inline-flex items-center gap-2 font-semibold ${tone(status)}`}>
                    <span className={`h-2 w-2 rounded-full ${dot(status)}`} />
                    {status}
                  </span>
                </td>
                {showActions && (
                  <td className="px-3 py-4 text-center">
                    {canBlock && status === "Blocked" ? (
                      <Link href={actionHref(id, "block")} className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft">
                        Unblock
                      </Link>
                    ) : canDisconnect && status !== "Disconnected" ? (
                      <Link href={actionHref(id, "disconnect")} className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft">
                        Disconnect
                      </Link>
                    ) : canBlock && status !== "Blocked" ? (
                      <Link href={actionHref(id, "block")} className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">
                        Block
                      </Link>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={9} className="px-5 py-10 text-center text-faint">
                  {query ? "No users match this search." : "No users on this router yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </article>
  );
}
