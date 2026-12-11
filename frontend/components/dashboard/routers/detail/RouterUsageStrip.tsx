"use client";

// The summary row under the router's name, shown on every tab: is the router online, how many customers
// are online / offline, speed now, data and money today. Click it for the full Data Usage tab.
import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

import { money } from "@/components/dashboard/shared/currency";
import { useRouterUsage } from "./useRouterUsage";
import { useRouterReport } from "./useRouterReport";
import { fmtBytes, fmtRate, periodTotals } from "./routerUsageMath";

function Cell({ label, children, sub, testId }: { label: string; children: ReactNode; sub?: string; testId?: string }) {
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap px-3 py-2" data-testid={testId} title={sub}>
      <span className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</span>
      <span className="text-sm font-bold text-ink">{children}</span>
    </span>
  );
}

export function RouterUsageStrip({
  routerIp,
  onOpen,
  routerOnline,
  usersOnline,
  usersOffline,
}: {
  routerIp: string;
  onOpen: () => void;
  routerOnline: boolean;
  usersOnline: number;
  usersOffline: number;
}) {
  const { data } = useRouterUsage(routerIp, 10000);
  const { report } = useRouterReport(routerIp, 60000);
  const [openedAt] = useState(() => Date.now());
  const nowMs = data?.now ?? openedAt;
  const today = useMemo(() => periodTotals(data?.hours ?? [], nowMs).today, [data, nowMs]);
  const money_ = useMemo(() => {
    const d = new Date(nowMs);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    let day = 0, month = 0, sold = 0;
    for (const s of report?.sales ?? []) {
      const t = Date.parse(s.at);
      if (t >= monthStart) month += s.amount;
      if (t >= dayStart) { day += s.amount; if (!s.free) sold += 1; }
    }
    return { day, month, sold };
  }, [report, nowMs]);
  const live = data?.live;

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="router-usage-strip"
      className="mb-6 flex w-full flex-wrap items-center divide-x divide-line overflow-hidden rounded-xl border border-line bg-surface text-left hover:border-line-strong"
    >
      <Cell label="Router" testId="strip-router" sub={live?.fresh ? "Traffic flowing now" : "No traffic right now"}>
        <span className="inline-flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: routerOnline ? "#16a34a" : "#9ca3af" }} />
          {routerOnline ? "Online" : "Offline"}
        </span>
      </Cell>
      <Cell label="Users online" testId="strip-users-online" sub="Using the internet">
        <span style={{ color: usersOnline ? "#16a34a" : undefined }}>{usersOnline}</span>
      </Cell>
      <Cell label="Users offline" testId="strip-users-offline" sub="Connected, logged out">{usersOffline}</Cell>
      <Cell label="Speed">↓ {fmtRate(live?.downBytesPerSec ?? 0)} ↑ {fmtRate(live?.upBytesPerSec ?? 0)}</Cell>
      <Cell label="Data today" sub={`↓ ${fmtBytes(today.down)} ↑ ${fmtBytes(today.up)}`}>{fmtBytes(today.total)}</Cell>
      <Cell label="Revenue today" testId="strip-revenue" sub={`This month ${money(money_.month)} · ${money_.sold} sold today`}>{money(money_.day)}</Cell>
      <span className="ml-auto flex items-center gap-1 self-stretch px-3 text-xs font-bold text-ink">
        See everything <ArrowRight size={14} />
      </span>
    </button>
  );
}
