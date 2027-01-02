"use client";

import { isDeviceBrand } from "@/components/dashboard/routers/deviceBrands";
import { useState } from "react";
import { Router } from "lucide-react";
import Link from "@/components/shared/AppLink";
import type { MouseEvent } from "react";

import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { useDashboardScope } from "../overview/useDashboardScope";
import { PercentageBar } from "../shared/PercentageBar";
import { RouterActionsMenu } from "./RouterActionsMenu";
import { ConnectionBadge } from "./ConnectionBadge";
import { useRouterControl } from "./useRouterControl";
import { routerLiveStatus } from "./routerLiveStatus";
import { routerHealth } from "./deviceHealth";
import { HealthTag, StatusLight } from "./StatusLight";
import { RouterPicture } from "./RouterPicture";

export function NetworkStatusCard({
  expanded = false,
}: {
  expanded?: boolean;
} = {}) {
  const {
    routers: allRouters,
    routerEnabled,
    openRouterAction,
    openRouterActions,
    closeAllActionMenus,
    accessPoints,
  } = useDashboard();
  const { control } = useRouterControl();
  const portal = usePortal();

  // The small version on the main dashboard follows the dashboard filter;
  // the full router list always shows every router.
  const { routers: filteredRouters } = useDashboardScope();
  const routers = expanded ? allRouters : filteredRouters;

  const [open, setOpen] = useState(false); // every router, across the whole dashboard
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);

  function handleOpenActions(ip: string, event: React.MouseEvent<HTMLElement>) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setMenuRect(rect);
    openRouterActions(ip);
  }

  const rows = routers.map((router) => {
    const live = routerLiveStatus(router, control[router.ip], routerEnabled);
    return { router, live, health: routerHealth(router, live, accessPoints, allRouters) };
  });
  const onlineCount = rows.filter((x) => x.live === "Online").length;
  const offlineCount = routers.length - onlineCount;
  const attentionCount = rows.filter((x) => x.live === "Online" && x.health.level !== "good").length;

  return (
    <section data-open={open} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]  ">
      <div className="flex items-center justify-between border-b border-line px-5 py-4 ">
        <h3 className="text-base font-bold">Network Status</h3>

        {!expanded && (
          <button
            type="button"
            data-testid="network-toggle"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:bg-soft"
          >
            {open ? "Show less" : "View all"}
          </button>
        )}
      </div>

      <div className="flex items-center gap-4 border-b border-line-soft px-5 py-3 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <StatusLight level="good" size={8} />
          {onlineCount} Online
        </span>
        {attentionCount > 0 && (
          <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "#b45309" }} data-testid="network-attention">
            <StatusLight level="warning" size={8} />
            {attentionCount} need{attentionCount === 1 ? "s" : ""} attention
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 font-semibold text-red-500">
          <StatusLight level={offlineCount ? "problem" : "off"} size={8} />
          {offlineCount} Offline
        </span>
        <span className="text-faint">= {routers.length} total</span>
      </div>

      <div
        className={
          expanded || open
            ? "overflow-x-auto"
            : "max-h-[420px] overflow-auto"
        }
      >
        <table
          className={`w-full text-left text-sm ${expanded ? "" : "min-w-[960px] [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3"}`}
        >
          <thead className="sticky top-0 bg-surface text-muted  ">
            <tr>
              <th className="px-6 py-4 font-semibold">Router</th>
              <th className="px-4 py-4 font-semibold">IP Address</th>
              <th className="px-4 py-4 font-semibold">Status</th>
              <th className="px-4 py-4 font-semibold">Uptime</th>
              <th className="px-4 py-4 font-semibold">Clients</th>
              <th className="px-4 py-4 font-semibold">CPU</th>
              <th className="px-4 py-4 font-semibold">Memory</th>
              <th className="px-4 py-4 font-semibold">Last Seen</th>
              {!portal && <th className="px-4 py-4 text-center font-semibold">
                Actions
              </th>}
            </tr>
          </thead>

          <tbody>
            {rows.map(({ router, live, health }) => {

              return (
                <tr
                  key={router.ip}
                  className="border-t border-line-soft transition hover:bg-surface  /70"
                >
                  <td className="px-6 py-4 font-semibold">
                    <Link
                      href={`/dashboards/configuration/routers/${encodeURIComponent(router.ip)}`}
                      className="inline-flex items-center gap-3 hover:text-ink"
                    >
                      {isDeviceBrand(router.vendor) ? (
                        <Router size={19} />
                      ) : (
                        <span className="flex h-8 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line-soft bg-white p-0.5">
                          <RouterPicture router={router} />
                        </span>
                      )}
                      {router.name}
                      <ConnectionBadge router={router} control={control[router.ip]} />
                    </Link>
                  </td>

                  <td className="px-4 py-4">{router.ip}</td>

                  <td className="px-4 py-4">
                    <HealthTag
                      level={health.level}
                      label={health.level === "good" ? "Online" : live === "Disabled" ? "Disabled" : health.label}
                      reasons={health.reasons}
                    />
                  </td>

                  <td className="px-4 py-4 font-medium">{router.uptime}</td>

                  <td className="px-4 py-4">{router.clients}</td>

                  <td className="px-4 py-4">
                    {live === "Online" ? <PercentageBar value={router.cpu} /> : "—"}
                  </td>

                  <td className="px-4 py-4">
                    {live === "Online" ? <PercentageBar value={router.memory} /> : "—"}
                  </td>

                  <td className="px-4 py-4 text-muted">
                    {router.lastSeen}
                  </td>

                  {!portal && <td className="px-4 py-4 text-center">
                    <button
                      type="button"
                      onClick={(event) => handleOpenActions(router.ip, event)}
                      className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft"
                    >
                      Actions
                    </button>

                    {openRouterAction === router.ip && (
                      <RouterActionsMenu
                        router={router}
                        anchorRect={menuRect}
                        onClose={closeAllActionMenus}
                      />
                    )}
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
