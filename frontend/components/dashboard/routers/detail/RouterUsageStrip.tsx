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
    <div className="min-w-[120px] flex-1 px-4 py-3" data-testid={testId}>
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-0.5 text-lg font-black leading-tight text-ink">{children}</div>
      {sub && <p className="mt-0.5 truncate text-[11px] text-faint">{sub}</p>}
    </div>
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
      className="mb-6 flex w-full flex-wrap items-stretch divide-x divide-line overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-[0_4px_16px_rgba(26,26,26,0.05)] hover:border-line-strong"
    >
      <Cell label="Router" testId="strip-router" sub={live?.fresh ? "Traffic flowing now" : "No traffic right now"}>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: routerOnline ? "#16a34a" : "#9ca3af" }} />
          {routerOnline ? "Online" : "Offline"}
        </span>
      </Cell>
      <Cell label="Users online" testId="strip-users-online" sub="Using the internet">
        <span style={{ color: usersOnline ? "#16a34a" : undefined }}>{usersOnline}</span>
      </Cell>
      <Cell label="Users offline" testId="strip-users-offline" sub="Connected, logged out">{usersOffline}</Cell>
      <Cell label="Speed now" sub={`↑ ${fmtRate(live?.upBytesPerSec ?? 0)} upload`}>↓ {fmtRate(live?.downBytesPerSec ?? 0)}</Cell>
      <Cell label="Data today" sub={`↓ ${fmtBytes(today.down)} ↑ ${fmtBytes(today.up)}`}>{fmtBytes(today.total)}</Cell>
      <Cell label="Revenue today" testId="strip-revenue" sub={`This month ${money(money_.month)} · ${money_.sold} sold today`}>{money(money_.day)}</Cell>
      <span className="flex items-center gap-1 bg-soft px-4 text-xs font-bold text-ink">
        See everything <ArrowRight size={14} />
      </span>
    </button>
  );
}
