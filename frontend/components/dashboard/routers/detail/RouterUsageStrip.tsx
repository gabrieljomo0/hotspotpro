"use client";

// A one-line summary of this router's data under its name, shown on every tab:
// speed right now, customers online, data used today. Click it for the full Data Usage tab.
import { useMemo } from "react";
import { Activity } from "lucide-react";

import { useRouterUsage } from "./useRouterUsage";
import { fmtBytes, fmtRate, periodTotals } from "./routerUsageMath";

export function RouterUsageStrip({ routerIp, onOpen, inline = false }: { routerIp: string; onOpen: () => void; inline?: boolean }) {
  const { data } = useRouterUsage(routerIp, 10000);
  const today = useMemo(() => periodTotals(data?.hours ?? [], data?.now ?? Date.now()).today, [data]);
  const live = data?.live;

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="router-usage-strip"
      className={
        inline
          ? "flex w-full flex-wrap items-center gap-x-6 gap-y-2 rounded-lg px-1 py-1 text-left hover:bg-soft-2"
          : "mb-6 flex w-full flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-surface px-5 py-3 text-left hover:bg-soft-2"
      }
    >
      <span className="flex items-center gap-2 text-sm font-bold text-ink">
        <Activity size={16} className="text-ink" />
        Data usage
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${live?.fresh ? "bg-tint text-ink" : "bg-soft text-muted"}`}>
          {live?.fresh ? "LIVE" : "IDLE"}
        </span>
      </span>
      <span className="text-sm text-ink-2">↓ <strong className="text-ink">{fmtRate(live?.downBytesPerSec ?? 0)}</strong></span>
      <span className="text-sm text-ink-2">↑ <strong className="text-ink">{fmtRate(live?.upBytesPerSec ?? 0)}</strong></span>
      <span className="text-sm text-ink-2"><strong className="text-ink">{live?.online ?? 0}</strong> online</span>
      <span className="text-sm text-ink-2">Today <strong className="text-ink">{fmtBytes(today.total)}</strong></span>
      <span className="ml-auto text-xs font-semibold text-ink">See everything →</span>
    </button>
  );
}
