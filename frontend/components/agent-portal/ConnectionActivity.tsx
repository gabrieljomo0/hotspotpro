"use client";

// The agent's own customers online, hour by hour today: counted on the server from each of the
// agent's vouchers' on/off history (the router reports who is online every few seconds), plus
// whoever is online right now. No made-up shape.
import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { ActiveUser } from "../dashboard/data/dashboard-data";

type Hour = { hour: number; users: number };

export function ConnectionActivity({ scopedUsers, routerIp }: { scopedUsers: ActiveUser[]; routerIp: string | null }) {
  const online = scopedUsers.filter((u) => u.status === "Online" || u.status === "Idle").length;
  const [hours, setHours] = useState<Hour[] | null>(null);
  // The hour the history was last loaded in (the current hour, refreshed every minute).
  const [thisHour, setThisHour] = useState(0);

  useEffect(() => {
    if (!routerIp) return;
    let stop = false;
    const load = () => {
      const since = new Date().setHours(0, 0, 0, 0);
      fetch(`/api/reports/router-online?router=${encodeURIComponent(routerIp)}&since=${since}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => { if (!stop) { setHours(Array.isArray(body?.hours) ? body.hours : []); setThisHour(Math.floor(Date.now() / 3_600_000) * 3_600_000); } })
        .catch(() => { if (!stop) { setHours([]); setThisHour(Math.floor(Date.now() / 3_600_000) * 3_600_000); } });
    };
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60_000);
    return () => { stop = true; clearTimeout(first); clearInterval(t); };
  }, [routerIp]);

  // Whoever is online right now counts in the current hour, even before the router's on/off
  // history has caught up (so the box never says "nobody today" while customers are connected).
  const raw = hours ?? [];
  const withNow = raw.some((h) => h.hour === thisHour)
    ? raw.map((h) => (h.hour === thisHour ? { ...h, users: Math.max(h.users, online) } : h))
    : online > 0 && hours !== null
      ? [...raw, { hour: thisHour, users: online }]
      : raw;
  const series = withNow.map((h) => ({ time: new Date(h.hour).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), users: h.users }));
  const peak = series.reduce((m, p) => Math.max(m, p.users), 0);

  return (
    <article data-testid="connection-activity" className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">Customers online today</h3>
        <p className="text-xs text-muted">Now {online}{peak ? ` · busiest hour ${peak}` : ""}</p>
      </div>
      {!routerIp ? (
        <p className="flex h-24 items-center justify-center text-sm text-faint">No router assigned to you yet.</p>
      ) : hours === null ? (
        <p className="flex h-24 items-center justify-center text-sm text-faint">Loading…</p>
      ) : peak === 0 ? (
        <p className="flex h-24 items-center justify-center text-center text-sm text-faint">None of your customers have been online today yet.</p>
      ) : (
        <div className="mt-5 h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--hp-line)" />
              <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip formatter={(value) => [`${value} customer${value === 1 ? "" : "s"}`, "Online in that hour"]} contentStyle={{ borderRadius: "10px", border: "1px solid var(--hp-line)" }} />
              <Area type="stepAfter" dataKey="users" stroke="var(--hp-chart)" strokeWidth={2.5} fill="var(--hp-chart)" fillOpacity={0.15} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </article>
  );
}
