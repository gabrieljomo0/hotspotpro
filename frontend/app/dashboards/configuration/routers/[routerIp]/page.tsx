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
import { MoreVertical, RefreshCcw, Loader2, Ticket } from "lucide-react";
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
import { AdminPasswordReminder, RouterLoginsCard } from "@/components/dashboard/routers/detail/RouterLogins";
import { RouterLogsTab } from "@/components/dashboard/routers/detail/RouterLogsTab";
import { RouterSettingsTab } from "@/components/dashboard/routers/detail/router-settings/RouterSettingsTab";
import { RouterMoreActionsMenu } from "@/components/dashboard/routers/detail/RouterMoreActionsMenu";
import { RouterConfirmDialog, type ConfirmDialogState } from "@/components/dashboard/routers/detail/RouterConfirmDialog";
import { useRouterControl } from "@/components/dashboard/routers/useRouterControl";
import { routerLiveStatus } from "@/components/dashboard/routers/routerLiveStatus";
import { PauseInternetPanel } from "@/components/dashboard/routers/PauseInternetPanel";
import { RuijieRouterView } from "@/components/dashboard/routers/ruijie/RuijieRouterView";

// A rarely-opened settings popup — loaded only when actually needed.
const NotificationContactsModal = dynamic(
  () => import("@/components/dashboard/routers/detail/NotificationContactsModal").then((m) => m.NotificationContactsModal),
  { ssr: false },
);

const TABS = ["System Information", "Hotspot", "Pause Internet", "Captive Portal", "Data Usage", "Reports", "Internet Users", "Assigned Agents", "Multi-WAN", "Logs", "Advanced"] as const;
type Tab = (typeof TABS)[number];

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
        className="mb-4 inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-surface"
      >
        ← Back to Routers
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span data-testid="router-thumb" className="flex h-12 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface p-1">
            <RouterPicture router={router} />
          </span>
          <h1 className="text-2xl font-black text-ink md:text-3xl">{router.name}</h1>
          <span data-testid="router-model-badge" className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink-2">
            {routerModelLabel(router)}
          </span>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${isEnabled ? "bg-soft text-ink" : "bg-red-100 text-red-700"}`}>
            {live}
          </span>
          {site && (
            <Link
              href={`/dashboards/configuration/sites/${encodeURIComponent(site.id)}`}
              data-testid="router-site-link"
              className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-ink hover:bg-surface"
            >
              {site.name}
            </Link>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/dashboards/vouchers?router=${encodeURIComponent(router.ip)}${router.siteId ? `&site=${encodeURIComponent(router.siteId)}` : ""}`}
            data-testid="router-vouchers"
            title="All vouchers for this router (and its site)"
            className="inline-flex items-center gap-2 rounded-xl border border-focus bg-surface px-4 py-2.5 text-sm font-bold text-ink hover:bg-soft"
          >
            <Ticket size={15} />
            Vouchers
          </Link>
          <button
            type="button"
            data-testid="reprovision-open"
            onClick={() => openReprovisionScript(router.ip)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <RefreshCcw size={15} />
            Reprovision
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={(event) => {
                setMoreRect((event.currentTarget as HTMLElement).getBoundingClientRect());
                setMoreOpen((current) => !current);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              <MoreVertical size={15} />
              More Actions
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

      {setupNotice && (
        <div data-testid="setup-success" className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-soft p-4">
          <div>
            <p className="text-sm font-bold text-ink">Router connected successfully. Thank you for using our system.</p>
            <p className="mt-1 text-sm text-ink">Set up the captive portal below. This is the login page customers see when they join the WiFi.</p>
          </div>
          <button
            type="button"
            onClick={() => setSetupNotice(false)}
            className="rounded-lg border border-focus bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-surface"
          >
            Dismiss
          </button>
        </div>
      )}

      <RouterConnectionBanner router={router} onReconnect={() => startRouterTask("reconnect", router.ip)} />

      <AdminPasswordReminder router={router} />

      {tab !== "Data Usage" && <RouterUsageStrip routerIp={router.ip} onOpen={() => setTab("Data Usage")} />}

      <nav className="mb-6 flex flex-wrap gap-2 border-b border-line-soft pb-4">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
              tab === t ? "bg-soft text-ink" : "text-muted hover:bg-surface"
            }`}
          >
            {t}
          </button>
        ))}
      </nav>

      {tab === "System Information" && (
        <div className="space-y-6">
          <SystemInformationTab router={router} isEnabled={isEnabled} connectedUserCount={router.clients ?? connectedUsers.length} />
          <RouterLoginsCard router={router} />
        </div>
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

      <RouterConfirmDialog dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />

      {notifModalOpen && (
        <NotificationContactsModal router={router} onClose={() => setNotifModalOpen(false)} />
      )}
    </section>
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
