"use client";

// This router's Internet Users tab: live check-in names joined to Active Users.
import Link from "next/link";
import { Users } from "lucide-react";
import { StatusLight } from "../StatusLight";

import { useDashboard } from "../../context/DashboardContext";
import { getUserId } from "../../active-users/userLinks";
import { connectionStatus } from "../../active-users/sessionInsights";

export function InternetUsersTab({
  names,
  routerIp,
}: {
  names: string[];
  routerIp: string;
}) {
  const { users, getConnectionState } = useDashboard();
  const rows = names.map((name) => {
    const user =
      users.find(
        (u) =>
          u.voucherUsername.toLowerCase() === name.toLowerCase() ||
          getUserId(u).toLowerCase() === name.toLowerCase(),
      ) ?? null;
    const id = user ? getUserId(user) : name;
    const status = user ? connectionStatus(getConnectionState(id)) : "Online";
    return { name, user, id, status };
  });

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-2 border-b border-line-soft px-5 py-3.5">
        <Users size={16} className="text-ink" />
        <p className="text-sm font-bold text-ink">Connected now</p>
        <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-ink">{names.length}</span>
      </div>
      {names.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-soft text-muted">
            <Users size={20} />
          </span>
          <p className="text-sm font-semibold text-ink">No one is connected</p>
          <p className="text-xs text-muted">The list updates each time the router checks in.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line-soft">
          {rows.map(({ name, user, id, status }) => (
            <li key={`${routerIp}-${name}`} className="flex items-center gap-3 px-5 py-3 text-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-black text-ink">
                {(user?.phone || name).replace(/[^a-z0-9]/gi, "").slice(-2).toUpperCase() || "?"}
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/dashboards/active-users/${encodeURIComponent(id)}`} className="font-semibold text-ink hover:underline">
                  {user?.phone || name}
                </Link>
                <p className="truncate text-xs text-muted">
                  {[name !== (user?.phone || name) ? name : "", user?.package, user?.macAddress].filter(Boolean).join(" · ") || "Voucher login"}
                </p>
              </div>
              <span className="hidden items-center gap-1.5 text-xs font-semibold text-ink-2 sm:inline-flex">
                <StatusLight online={status === "Online"} size={7} />
                {status}
              </span>
              <Link
                href={`/dashboards/active-users/${encodeURIComponent(id)}/disconnect`}
                className="rounded-lg border border-line-strong px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-soft"
              >
                Disconnect
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
