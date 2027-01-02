"use client";

// Inactive users: customers who still have a session but are not using it right now —
// paused by you (signed out until you resume them) or away (their device left the Wi-Fi).

import Link from "@/components/shared/AppLink";
import { useState } from "react";
import { Clock, Database, PauseCircle, Play, Search, WifiOff } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { useCodeText, useVoucherRights } from "@/components/dashboard/vouchers/voucherRights";
import { getUserId, userActionHref } from "@/components/dashboard/active-users/userLinks";

type Show = "all" | "paused" | "away";

export default function InactiveUsersPage() {
  const { users, getConnectionState, togglePauseUser, routers } = useDashboard();
  const rights = useVoucherRights();
  const { userText } = useCodeText();
  const [show, setShow] = useState<Show>("all");
  const [query, setQuery] = useState("");

  const rows = users
    .map((user) => {
      const id = getUserId(user);
      const state = getConnectionState(id);
      return { user, id, paused: state.paused, away: !state.paused && state.away };
    })
    .filter((r) => r.paused || r.away);

  const pausedCount = rows.filter((r) => r.paused).length;
  const awayCount = rows.filter((r) => r.away).length;
  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (show === "all" || (show === "paused" ? r.paused : r.away)) &&
      (!q || r.id.toLowerCase().includes(q) || r.user.phone.toLowerCase().includes(q) || r.user.package.toLowerCase().includes(q)),
  );
  const routerName = (ip?: string) => (ip ? routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip : null);

  const chips: { key: Show; label: string; count: number }[] = [
    { key: "all", label: "All", count: rows.length },
    { key: "paused", label: "Paused", count: pausedCount },
    { key: "away", label: "Away", count: awayCount },
  ];

  return (
    <section className="w-full">
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Inactive Users
        <InfoTip label="About inactive users">
          Customers who still have time on their voucher but are not using it now. Paused: you paused them, so they are signed out
          until you press Resume. Away: their phone left the Wi-Fi; they come back on their own when they reconnect.
        </InfoTip>
      </h1>

      <UsersNavTabs />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            data-testid={`inactive-chip-${chip.key}`}
            onClick={() => setShow(chip.key)}
            aria-pressed={show === chip.key}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
              show === chip.key ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-2 hover:border-line-strong"
            }`}
          >
            {chip.label}
            <span className={`rounded-full px-1.5 text-xs tabular-nums ${show === chip.key ? "bg-surface/20" : "bg-soft"}`}>{chip.count}</span>
          </button>
        ))}
        <label className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
          <Search size={14} className="text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search user or package"
            className="w-44 bg-transparent outline-none placeholder:text-faint"
          />
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="inactive-empty">
          <PauseCircle size={28} className="mx-auto text-faint" />
          <p className="mt-2 text-sm font-semibold text-ink">{rows.length === 0 ? "Everyone with a session is online" : "Nothing matches"}</p>
          <p className="mt-0.5 text-xs text-muted">
            {rows.length === 0 ? "Paused customers and customers who left the Wi-Fi show up here." : "Try another filter or search."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="inactive-grid">
          {shown.map(({ user, id, paused }) => (
            <article key={id} className="flex flex-col rounded-2xl border border-line bg-surface p-4" data-testid="inactive-card">
              <div className="flex items-start gap-3">
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${paused ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {paused ? <PauseCircle size={18} /> : <WifiOff size={18} />}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={userActionHref(id)} className="block truncate font-semibold text-ink hover:underline">
                    {userText(user, id)}
                  </Link>
                  <p className="truncate text-xs text-muted">
                    {user.package}
                    {routerName(user.routerIp) ? ` · ${routerName(user.routerIp)}` : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${paused ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {paused ? "Paused" : "Away"}
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-soft/60 px-2.5 py-2">
                  <dt className="flex items-center gap-1 text-[11px] font-semibold text-muted">
                    <Clock size={11} /> Time left
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold text-ink">{user.timeLeft || "—"}</dd>
                </div>
                <div className="rounded-lg bg-soft/60 px-2.5 py-2">
                  <dt className="flex items-center gap-1 text-[11px] font-semibold text-muted">
                    <Database size={11} /> Data left
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold text-ink">{user.dataLeft || "—"}</dd>
                </div>
              </dl>

              <div className="mt-3 flex gap-2">
                {rights.pause && (paused ? (
                  <button
                    type="button"
                    data-testid="inactive-resume"
                    onClick={() => togglePauseUser(id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Play size={13} />
                    Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="inactive-pause"
                    onClick={() => togglePauseUser(id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft"
                  >
                    <PauseCircle size={13} />
                    Pause
                  </button>
                ))}
                <Link
                  href={userActionHref(id)}
                  className="inline-flex flex-1 items-center justify-center rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft"
                >
                  Details
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
