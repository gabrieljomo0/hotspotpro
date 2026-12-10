"use client";

// This is a specific router's own page (System Information, Hotspot,
// Captive Portal, Reports, Internet Users, Assigned Agents, Multi-WAN tabs).
// It used to be one 876-line file with every tab's markup, the actions
// menu, and two modals all mixed together. It's now broken into small
// focused pieces under components/dashboard/routers/detail/, so editing
// one tab (say, adding a field to Multi-WAN) can't accidentally break
// another tab or the actions menu.
//
// This file's job is just to: load the router, work out which tab is
// active, and render the right piece for it.

import { MainHotspotSettings } from "@/components/dashboard/settings/MainHotspotSettings";
import { routerModelLabel } from "@/components/dashboard/routers/routerModel";
import { RouterPicture } from "@/components/dashboard/routers/RouterPicture";
import { use, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Activity, BarChart3, LayoutDashboard, Loader2, MoreVertical, Network, PanelsTopLeft, PauseCircle, RefreshCcw, ScrollText, Settings2, Ticket, UserCheck, Users, Wifi, type LucideIcon } from "lucide-react";
import { openReprovisionScript } from "@/components/dashboard/shared/editEvents";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import { agentsAssignedToRouter } from "@/components/dashboard/agents/routerAgents";
import { RouterCaptivePortalPanel } from "@/components/dashboard/routers/RouterCaptivePortalPanel";

import { SystemInformationTab } from "@/components/dashboard/routers/detail/SystemInformationTab";
import { ReportsTab } from "@/components/dashboard/routers/detail/ReportsTab";
import { RouterConnectionBanner } from "@/components/dashboard/routers/detail/RouterConnectionBanner";
import { RouterUsageStrip } from "@/components/dashboard/routers/detail/RouterUsageStrip";
import { DataUsageTab } from "@/components/dashboard/routers/detail/DataUsageTab";
import { InternetUsersTab } from "@/components/dashboard/routers/detail/InternetUsersTab";
import { AccessPointsTab } from "@/components/dashboard/routers/detail/AccessPointsTab";
import { MultiWanTab } from "@/components/dashboard/routers/detail/MultiWanTab";
import { OpenPortsCard } from "@/components/dashboard/routers/detail/OpenPortsCard";
import { AdminPasswordReminder } from "@/components/dashboard/routers/detail/RouterLogins";
import { RouterLogsTab } from "@/components/dashboard/routers/detail/RouterLogsTab";
import { RouterSettingsTab } from "@/components/dashboard/routers/detail/router-settings/RouterSettingsTab";
import { RouterMoreActionsMenu } from "@/components/dashboard/routers/detail/RouterMoreActionsMenu";
import { RouterConfirmDialog, type ConfirmDialogState } from "@/components/dashboard/routers/detail/RouterConfirmDialog";
import { useRouterControl } from "@/components/dashboard/routers/useRouterControl";
import { routerLiveStatus } from "@/components/dashboard/routers/routerLiveStatus";
import { PauseInternetPanel } from "@/components/dashboard/routers/PauseInternetPanel";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { ago } from "@/components/dashboard/routers/detail/routerUsageMath";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { RuijieRouterView } from "@/components/dashboard/routers/ruijie/RuijieRouterView";

// A rarely-opened settings popup — loaded only when actually needed.
const NotificationContactsModal = dynamic(
  () => import("@/components/dashboard/routers/detail/NotificationContactsModal").then((m) => m.NotificationContactsModal),
  { ssr: false },
);

const TABS = ["System Information", "Hotspot", "Pause Internet", "Captive Portal", "Data Usage", "Reports", "Internet Users", "Assigned Agents", "Multi-WAN", "Logs", "Advanced"] as const;
type Tab = (typeof TABS)[number];

const TAB_GROUPS: Array<{ label: string; tabs: Tab[] }> = [
  { label: "Overview", tabs: ["System Information", "Internet Users", "Assigned Agents", "Logs"] },
  { label: "Hotspot", tabs: ["Hotspot", "Captive Portal", "Pause Internet"] },
  { label: "Usage", tabs: ["Data Usage", "Reports"] },
  { label: "Setup", tabs: ["Multi-WAN", "Advanced"] },
];
const TAB_LABEL: Partial<Record<Tab, string>> = { "System Information": "Overview", "Assigned Agents": "Agents" };
const TAB_ICON: Record<Tab, LucideIcon> = {
  "System Information": LayoutDashboard,
  "Internet Users": Users,
  "Assigned Agents": UserCheck,
  Logs: ScrollText,
  Hotspot: Wifi,
  "Captive Portal": PanelsTopLeft,
  "Pause Internet": PauseCircle,
  "Data Usage": Activity,
  Reports: BarChart3,
  "Multi-WAN": Network,
  Advanced: Settings2,
};
const TAB_ABOUT: Record<Tab, string> = {
  "System Information": "Health, access and details for this router at a glance.",
  "Internet Users": "People connected through this router right now. You can disconnect anyone from here.",
  "Assigned Agents": "Agents who sell vouchers for this router.",
  Logs: "What the router reported and what HotspotPro sent to it, newest first.",
  Hotspot: "This router's own WiFi and hotspot settings, then the main settings every router follows.",
  "Captive Portal": "The login page customers see when they join the WiFi.",
  "Pause Internet": "Stop or schedule internet on this router without changing anything else.",
  "Data Usage": "Speed right now and how much data customers used, by hour and day.",
  Reports: "Sales and usage reports for this router.",
  "Multi-WAN": "Use more than one internet line on this router, for backup or to share the load.",
  Advanced: "Router-level settings. Changes are sent to the router on its next check-in.",
};
const HEADER_BTN =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft";

function RouterDetailPageInner({
  params,
}: {
  params: Promise<{ routerIp: string }>;
}) {
  const { routerIp } = use(params);
  const decodedIp = decodeURIComponent(routerIp);
  const searchParams = useSearchParams();

  const { routers, routerEnabled, agents, users, startRouterTask, businessLocations } = useDashboard();
  const { control } = useRouterControl(decodedIp, 5000);
  const router = routers.find((r) => r.ip === decodedIp);

  const setupDone = searchParams.get("setup") === "done";
  const [tab, setTab] = useState<Tab>(
    searchParams.get("tab") === "captive-portal"
      ? "Captive Portal"
      : searchParams.get("tab") === "hotspot"
        ? "Hotspot"
        : searchParams.get("tab") === "pause"
          ? "Pause Internet"
        : searchParams.get("tab") === "data-usage"
          ? "Data Usage"
          : searchParams.get("tab") === "multiwan"
            ? "Multi-WAN"
            : searchParams.get("tab") === "logs"
              ? "Logs"
            : searchParams.get("tab") === "advanced"
              ? "Advanced"
              : "System Information",
  );
  const [setupNotice, setSetupNotice] = useState(setupDone);
  const [giveUp, setGiveUp] = useState(false);
  const site = router?.siteId ? businessLocations.find((s) => s.id === router.siteId) : undefined;
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreRect, setMoreRect] = useState<DOMRect | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [notifModalOpen, setNotifModalOpen] = useState(false);

  useEffect(() => {
    if (router || !setupDone) return;
    const timer = window.setTimeout(() => setGiveUp(true), 12000);
    return () => window.clearTimeout(timer);
  }, [router, setupDone]);

  if (!router) {
    if (setupDone && !giveUp) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="h-9 w-9 animate-spin text-ink" />
          <p className="text-sm font-bold text-ink">Router connected successfully.</p>
          <p className="text-sm text-muted">Opening the captive portal settings…</p>
        </div>
      );
    }
    return (
      <div className="p-6">
        <NotFoundCard message="This router may have been removed." backHref="/dashboards/configuration/routers" />
      </div>
    );
  }

  // Ruijie gateways have none of the MikroTik tabs (check-in, WinBox, setup script).
  if (router.vendor === "Ruijie") return <RuijieRouterView router={router} initialTab={searchParams.get("tab")} />;

  const live = routerLiveStatus(router, control[router.ip], routerEnabled);
  const isEnabled = live === "Online";

  // Prefer RADIUS / check-in routerIp so Active Users and this tab agree.
  const connectedUsers = users.filter((user) => user.routerIp === router.ip);
  const assignedAgents = agentsAssignedToRouter(agents, router.ip);

  function confirmAnd(title: string, message: string, action: () => void) {
    setConfirmDialog({ title, message, onConfirm: action });
  }

  return (
    <section className="w-full">
      <Link
        href="/dashboards/configuration/routers"
        className="mb-4 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-muted hover:bg-soft hover:text-ink"
      >
        ← Routers
      </Link>

      {/* Header: who this router is, its live status, and the main actions */}
      <header data-testid="router-header" className="mb-4 rounded-2xl border border-line bg-surface p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span data-testid="router-thumb" className="flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line-soft bg-white p-1.5">
              <RouterPicture router={router} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-black text-ink md:text-2xl">{router.name}</h1>
                <span
                  data-testid="router-status"
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${
                    isEnabled ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : live === "Disabled" ? "bg-soft text-muted ring-line" : "bg-red-50 text-red-700 ring-red-200"
                  }`}
                >
                  {live !== "Disabled" && <StatusLight online={isEnabled} size={7} />}
                  {live}
                </span>
                {!isEnabled && live !== "Disabled" && (
                  <LastOnline at={control[router.ip]?.lastCheckInAt ?? null} />
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span data-testid="router-model-badge">{routerModelLabel(router)}</span>
                {site && (
                  <Link href={`/dashboards/configuration/sites/${encodeURIComponent(site.id)}`} data-testid="router-site-link" className="font-semibold text-ink-2 hover:underline">
                    {site.name}
                  </Link>
                )}
                {/* Only a real public WinBox address: 192.168.216.x is the private tunnel stand-in, unusable from a normal PC. */}
                {router.winboxAddress && router.remoteAccessEnabled && !String(router.winboxAddress).startsWith("192.168.216.") && router.winboxAddress !== "192.168.88.1" && (
                  <span className="font-mono">WinBox {String(router.winboxAddress)}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/dashboards/vouchers?router=${encodeURIComponent(router.ip)}${router.siteId ? `&site=${encodeURIComponent(router.siteId)}` : ""}`}
              data-testid="router-vouchers"
              title="All vouchers for this router (and its site)"
              className={HEADER_BTN}
            >
              <Ticket size={15} /> Vouchers
            </Link>
            <button type="button" data-testid="reprovision-open" onClick={() => openReprovisionScript(router.ip)} className={HEADER_BTN}>
              <RefreshCcw size={15} /> Reprovision
            </button>
            <div className="relative">
              <button
                type="button"
                aria-label="More actions"
                title="More actions"
                onClick={(event) => {
                  setMoreRect((event.currentTarget as HTMLElement).getBoundingClientRect());
                  setMoreOpen((current) => !current);
                }}
                className={`${HEADER_BTN} px-2.5`}
              >
                <MoreVertical size={16} />
              </button>
              {moreOpen && (
                <RouterMoreActionsMenu
                  router={router}
                  anchorRect={moreRect}
                  onClose={() => setMoreOpen(false)}
                  onGoToMultiWan={() => setTab("Multi-WAN")}
                  onOpenNotifications={() => setNotifModalOpen(true)}
                />
              )}
            </div>
          </div>
        </div>
        <div className="mt-4 border-t border-line-soft pt-3">
          <RouterUsageStrip inline routerIp={router.ip} onOpen={() => setTab("Data Usage")} />
        </div>
      </header>

      {setupNotice && (
        <div data-testid="setup-success" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <StatusLight online />
          <p className="font-semibold">Router connected successfully.</p>
          <InfoTip label="What next?">Set up the captive portal below. This is the login page customers see when they join the WiFi.</InfoTip>
          <button type="button" onClick={() => setSetupNotice(false)} className="ml-auto rounded-lg px-2 py-1 text-xs font-bold hover:bg-emerald-100">
            Dismiss
          </button>
        </div>
      )}

      <RouterConnectionBanner router={router} onReconnect={() => startRouterTask("reconnect", router.ip)} />

      <AdminPasswordReminder router={router} />

      {/* Sections: a side menu on wide screens, a scrolling row on phones */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[196px_minmax(0,1fr)]">
        <nav aria-label="Router sections" data-testid="router-tabs" className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:gap-4 lg:overflow-visible lg:pb-0">
            {TAB_GROUPS.map((group) => (
              <div key={group.label} role="group" aria-label={group.label} className="flex shrink-0 gap-1 lg:flex-col lg:gap-0.5">
                <p className="hidden px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-faint lg:block">{group.label}</p>
                {group.tabs.map((t) => {
                  const Icon = TAB_ICON[t];
                  const active = tab === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      aria-current={active ? "page" : undefined}
                      className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                        active ? "bg-ink text-surface lg:bg-soft lg:text-ink lg:shadow-[inset_3px_0_0_var(--hp-primary)]" : "text-muted hover:bg-soft hover:text-ink"
                      }`}
                    >
                      <Icon size={16} className="shrink-0" />
                      {TAB_LABEL[t] ?? t}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>

        <main className="min-w-0">
          <div className="mb-4 flex items-center gap-2">
            <h2 className="text-lg font-black text-ink">{TAB_LABEL[tab] ?? tab}</h2>
            <InfoTip label={`About ${TAB_LABEL[tab] ?? tab}`}>{TAB_ABOUT[tab]}</InfoTip>
          </div>
          {tab === "System Information" && (
            <SystemInformationTab router={router} isEnabled={isEnabled} connectedUserCount={router.clients ?? connectedUsers.length} />
          )}

          {tab === "Hotspot" && (
            <div className="space-y-6">
              {/* One page: this router's own Wi-Fi / hotspot settings, then the main settings every router follows. */}
              <OpenPortsCard router={router} />
              <RouterCaptivePortalPanel router={router} section="hotspot" />
              <MainHotspotSettings compact />
            </div>
          )}
          {tab === "Pause Internet" && <PauseInternetPanel key={router.ip} router={router} />}
          {tab === "Captive Portal" && <RouterCaptivePortalPanel router={router} section="portal" />}

          {tab === "Data Usage" && <DataUsageTab router={router} />}

          {tab === "Reports" && <ReportsTab routerIp={router.ip} />}

          {tab === "Internet Users" && (
            <InternetUsersTab names={router.liveUsers ?? []} routerIp={router.ip} />
          )}

          {tab === "Assigned Agents" && <AccessPointsTab assignedAgents={assignedAgents} />}

          {tab === "Multi-WAN" && <MultiWanTab router={router} />}

          {tab === "Logs" && <RouterLogsTab router={router} />}

          {tab === "Advanced" && <RouterSettingsTab router={router} />}
        </main>
      </div>

      <RouterConfirmDialog dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />

      {notifModalOpen && (
        <NotificationContactsModal router={router} onClose={() => setNotifModalOpen(false)} />
      )}
    </section>
  );
}

// "Last online 8d ago" beside the Offline badge; the full date shows on hover.
function LastOnline({ at }: { at: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const t = at ? Date.parse(at) : NaN;
  return (
    <span data-testid="router-last-online" title={Number.isFinite(t) ? new Date(t).toLocaleString() : undefined} className="text-xs font-semibold text-muted">
      {Number.isFinite(t) ? `Last online ${ago(now - t)}` : "Never checked in"}
    </span>
  );
}

export default function RouterDetailPage({
  params,
}: {
  params: Promise<{ routerIp: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-9 w-9 animate-spin text-ink" />
        </div>
      }
    >
      <RouterDetailPageInner params={params} />
    </Suspense>
  );
}
