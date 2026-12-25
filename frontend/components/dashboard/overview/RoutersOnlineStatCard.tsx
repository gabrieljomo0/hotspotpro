"use client";

import { Router } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { isRouterLiveOnline } from "../routers/routerLiveStatus";
import { useRouterControl } from "../routers/useRouterControl";
import { StatCard } from "./StatCard";
import { useDashboardScope } from "./useDashboardScope";

export function RoutersOnlineStatCard() {
  const { routerEnabled } = useDashboard();
  const { control } = useRouterControl();
  // Only the routers inside the dashboard filter (all of them, by default).
  const { routers } = useDashboardScope();

  const onlineCount = routers.filter((router) => isRouterLiveOnline(router, control[router.ip], routerEnabled)).length;
  const offlineCount = routers.length - onlineCount;
  const pct = routers.length
    ? Math.round((onlineCount / routers.length) * 100)
    : 0;

  return (
    <StatCard href="/dashboards/configuration/routers" icon={Router} label="Routers Online" value={`${onlineCount} / ${routers.length}`}>
      <span className="text-muted">{pct}% online</span>
      {offlineCount > 0 && (
        <span className="inline-flex items-center gap-1 font-semibold is-off">
          <span className="h-1.5 w-1.5 rounded-full is-off-dot" />
          {offlineCount} down
        </span>
      )}
    </StatCard>
  );
}
