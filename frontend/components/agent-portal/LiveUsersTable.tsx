// The "who's connected right now" table — real ActiveUser rows scoped to
// this agent's router. Block/Disconnect open the same action pages as Active Users.
"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import type { ActiveUser } from "../dashboard/data/dashboard-data";
import type { AgentProfile } from "../dashboard/shared/types";
import { statusClass } from "./statusClass";
import { getUserId } from "../dashboard/active-users/userLinks";
import { connectionStatus } from "../dashboard/active-users/sessionInsights";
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

  return (
    <article className="overflow-hidden rounded-2xl bg-surface shadow-sm">
      <div className="flex flex-col gap-4 border-b p-4 xl:flex-row xl:items-center">
        <div className="flex items-center gap-3">
          <h3 className="font-bold">Live Users (Now)</h3>
          <span className="rounded-md bg-soft px-2 py-1 text-xs font-semibold text-ink">
            {onlineCount} Online
          </span>
        </div>

        <div className="ml-auto flex w-full gap-3 xl:w-auto">
          <div className="relative flex-1 xl:w-[300px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by phone or MAC..."
              className="h-10 w-full rounded-lg border border-line-strong pl-10 pr-4 text-sm outline-none focus:border-focus "
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[950px] text-left text-xs">
          <thead className="bg-soft-2 text-muted">
            <tr>
              <th className="px-4 py-3">User / Phone</th>
              <th className="px-4 py-3">Device</th>
              <th className="px-4 py-3">Time Left</th>
              <th className="px-4 py-3">Data Used</th>
              <th className="px-4 py-3">Data Left</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Package</th>
              {(canBlock || canDisconnect) && <th className="px-4 py-3">Action</th>}
            </tr>
          </thead>

          <tbody>
            {visible.map(({ user, id, status }) => (
              <tr key={id} className="border-t border-slate-100 hover:bg-soft">
                <td className="px-4 py-3 font-semibold">
                  <Link
                    href={`/agent-portal/${agent.id}/users/${encodeURIComponent(id)}`}
                    className="hover:underline"
                  >
                    <span
                      className={`mr-3 inline-block h-2 w-2 rounded-full ${
                        status === "Online"
                          ? "bg-emerald-500"
                          : status === "Blocked"
                            ? "bg-red-500"
                            : "bg-slate-400"
                      }`}
                    />
                    {getUserId(user)}
                  </Link>
                </td>
                <td className="px-4 py-3">{user.deviceType ?? "—"}</td>
                <td className="px-4 py-3">{user.timeLeft}</td>
                <td className="px-4 py-3">{user.dataUsed}</td>
                <td className="px-4 py-3">{user.dataLeft}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-md px-2 py-1 font-semibold ${statusClass(status)}`}>
                    {status}
                  </span>
                </td>
                <td className="px-4 py-3">{user.package}</td>
                {(canBlock || canDisconnect) && (
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {canBlock && status === "Blocked" ? (
                        <Link
                          href={actionHref(id, "block")}
                          className="rounded-md bg-soft px-2 py-1 font-semibold text-ink hover:bg-[#e8e8e8]"
                        >
                          Unblock
                        </Link>
                      ) : canDisconnect && status !== "Disconnected" ? (
                        <Link
                          href={actionHref(id, "disconnect")}
                          className="rounded-md bg-tint px-2 py-1 font-semibold text-ink hover:bg-[#ebe6dc]"
                        >
                          Disconnect
                        </Link>
                      ) : canBlock && status !== "Blocked" ? (
                        <Link
                          href={actionHref(id, "block")}
                          className="rounded-md bg-red-50 px-2 py-1 font-semibold text-red-700 hover:bg-red-100"
                        >
                          Block
                        </Link>
                      ) : (
                        <span>—</span>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-faint">
                  No users on this router yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between border-t px-4 py-3 text-xs">
        <p className="text-muted">
          Showing {visible.length} of {scopedUsers.length} users on this router
        </p>
      </div>
    </article>
  );
}
