"use client";

// The dashboard's "Cards" look: who is on and how the routers are, in small tiles with only what matters.
// "View all" goes to the full list of the same thing, on the dashboard itself.

import { useState, type MouseEvent, type ReactNode } from "react";
import Link from "@/components/shared/AppLink";
import { MoreVertical } from "lucide-react";
import { ActiveUserActionsMenu } from "../active-users/ActiveUserActionsMenu";
import { connectionStatus } from "../active-users/sessionInsights";
import { getUserId } from "../active-users/userLinks";
import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { RouterActionsMenu } from "../routers/RouterActionsMenu";
import { StatusLight } from "../routers/StatusLight";
import { routerHealth } from "../routers/deviceHealth";
import { routerLiveStatus } from "../routers/routerLiveStatus";
import { useRouterControl } from "../routers/useRouterControl";
import { useCodeText } from "../vouchers/voucherRights";
import { useDashboardScope } from "./useDashboardScope";

const SHOWN = 6;

function Card({ title, online, offline, total, empty, onViewAll, testId, children }: { title: string; online: number; offline: number; total: number; empty: string; onViewAll: () => void; testId: string; children: ReactNode }) {
  return (
    <section data-testid={testId} className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-ink">{title}</h3>
          <p className="mt-0.5 flex gap-3 text-xs font-semibold"><span className="is-on">{online} online</span><span className={offline ? "is-off" : "text-faint"}>{offline} offline</span></p>
        </div>
        {total > 0 && <button type="button" onClick={onViewAll} className="shrink-0 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:bg-soft">{total > SHOWN ? `View all ${total}` : "View all"}</button>}
      </div>
      {total === 0 ? <p className="py-6 text-center text-sm text-faint">{empty}</p> : <div className="grid gap-2.5 sm:grid-cols-2 lg:max-xl:grid-cols-1">{children}</div>}
    </section>
  );
}

function Tile({ light, name, href, detail, onMenu }: { light: ReactNode; name: string; href: string; detail: string; onMenu?: (event: MouseEvent<HTMLElement>) => void }) {
  return (
    <div data-testid="simple-tile" className="flex items-center gap-2.5 rounded-xl border border-line-soft py-2.5 pl-3 pr-1.5 transition hover:bg-soft">
      {light}
      <Link href={href} className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{name}</span>
        <span className="block truncate text-xs text-muted">{detail}</span>
      </Link>
      {onMenu && <button type="button" onClick={onMenu} aria-label={`Actions for ${name}`} className="shrink-0 rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"><MoreVertical size={16} /></button>}
    </div>
  );
}

export function ActiveUsersSimple({ onViewAll }: { onViewAll: () => void }) {
  const { getConnectionState, openUserAction, openUserActions, closeAllActionMenus } = useDashboard();
  const { users } = useDashboardScope();
  const { codeText } = useCodeText();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const rows = users.map((user) => { const id = getUserId(user); return { user, id, status: connectionStatus(getConnectionState(id)) }; });
  const online = rows.filter((r) => r.status === "Online");
  const shown = [...online, ...rows.filter((r) => r.status !== "Online")].slice(0, SHOWN);
  return (
    <Card testId="users-simple" title="Active Users" online={online.length} offline={rows.length - online.length} total={rows.length} empty="Nobody is connected right now." onViewAll={onViewAll}>
      {shown.map(({ user, id, status }) => (
        <div key={user.voucherUsername} className="min-w-0">
          <Tile
            light={<StatusLight level={status === "Online" ? "good" : status === "Paused" ? "warning" : "problem"} size={8} />}
            name={user.phone && user.phone !== "—" ? user.phone : codeText(user.voucherUsername)}
            href={`/dashboards/active-users/${encodeURIComponent(id)}`}
            detail={status === "Online" ? `${user.package} · ${user.timeLeft} left` : `${user.package} · ${status}`}
            onMenu={(e) => { setRect(e.currentTarget.getBoundingClientRect()); openUserActions(id); }}
          />
          {openUserAction === id && <ActiveUserActionsMenu userId={id} anchorRect={rect} onClose={closeAllActionMenus} usageCode={user.voucherUsername} />}
        </div>
      ))}
    </Card>
  );
}

export function NetworkSimple({ onViewAll }: { onViewAll: () => void }) {
  const { routers: allRouters, routerEnabled, openRouterAction, openRouterActions, closeAllActionMenus, accessPoints } = useDashboard();
  const { control } = useRouterControl();
  // Routers are the owner's to manage; an agent sees how theirs are doing.
  const portal = usePortal();
  const { routers } = useDashboardScope();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const rows = routers.map((router) => {
    const live = routerLiveStatus(router, control[router.ip], routerEnabled);
    return { router, live, health: routerHealth(router, live, accessPoints, allRouters) };
  });
  const online = rows.filter((r) => r.live === "Online").length;
  // What needs a look comes first.
  const urgency = { problem: 0, warning: 1, good: 2, off: 3 } as Record<string, number>;
  const shown = [...rows].sort((a, b) => (urgency[a.health.level] ?? 3) - (urgency[b.health.level] ?? 3)).slice(0, SHOWN);
  return (
    <Card testId="network-simple" title="Network Status" online={online} offline={rows.length - online} total={rows.length} empty="No routers yet." onViewAll={onViewAll}>
      {shown.map(({ router, live, health }) => (
        <div key={router.ip} className="min-w-0">
          <Tile
            light={<StatusLight level={health.level} size={8} />}
            name={router.name}
            href={`/dashboards/configuration/routers/${encodeURIComponent(router.ip)}`}
            detail={live === "Online" ? `${health.level === "good" ? "Online" : health.label} · ${router.clients} client${Number(router.clients) === 1 ? "" : "s"}` : live === "Disabled" ? "Disabled" : health.label}
            onMenu={portal ? undefined : (e) => { setRect(e.currentTarget.getBoundingClientRect()); openRouterActions(router.ip); }}
          />
          {openRouterAction === router.ip && <RouterActionsMenu router={router} anchorRect={rect} onClose={closeAllActionMenus} />}
        </div>
      ))}
    </Card>
  );
}
