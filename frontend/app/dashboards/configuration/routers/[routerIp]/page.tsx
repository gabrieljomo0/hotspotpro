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

import { useAccess, useRouterLocks } from "@/components/dashboard/shared/useAccess";
import { UnpaidRouterPanel } from "@/components/dashboard/routers/UnpaidRouter";
import { dateTimeText } from "@/lib/dates";
import { routerModelLabel } from "@/components/dashboard/routers/routerModel";
import { RouterPicture } from "@/components/dashboard/routers/RouterPicture";
import { use, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { MoreVertical, RefreshCcw, Loader2, Ticket } from "lucide-react";
import { RouterSince } from "@/components/dashboard/routers/ConnectionBadge";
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
import { RouterSignalTab } from "@/components/dashboard/signal/RouterSignalTab";
import { InternetUsersTab } from "@/components/dashboard/routers/detail/InternetUsersTab";
import { AccessPointsTab } from "@/components/dashboard/routers/detail/AccessPointsTab";
import { DetectedAccessPoints } from "@/components/dashboard/routers/detail/DetectedAccessPoints";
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
import { HealthTag, StatusLight } from "@/components/dashboard/routers/StatusLight";
import { routerHealth } from "@/components/dashboard/routers/deviceHealth";
import { ago } from "@/components/dashboard/routers/detail/routerUsageMath";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { NetworkMapPanel } from "@/components/dashboard/networkmap/NetworkMapPanel";
import { canUse } from "@/components/dashboard/shared/features";
import { SiteBlockingPanel } from "@/components/dashboard/settings/SiteBlockingPanel";
import { useMe } from "@/components/dashboard/shared/useMe";
import { BrandRouterView } from "@/components/dashboard/routers/BrandRouterView";
import { isDeviceBrand } from "@/components/dashboard/routers/deviceBrands";

// A rarely-opened settings popup — loaded only when actually needed.
const NotificationContactsModal = dynamic(
  () => import("@/components/dashboard/routers/detail/NotificationContactsModal").then((m) => m.NotificationContactsModal),
  { ssr: false },
);

const TABS = ["System Information", "Hotspot", "Pause Internet", "Captive Portal", "Site blocking", "Data Usage", "Reports", "Internet Users", "Signal", "Network Map", "Access Points", "Assigned Agents", "Multi-WAN", "Logs", "Advanced"] as const;
type Tab = (typeof TABS)[number];

const TAB_GROUPS: Array<{ label: string; tabs: Tab[] }> = [
  { label: "Overview", tabs: ["System Information", "Network Map", "Internet Users", "Signal", "Access Points", "Assigned Agents", "Logs"] },
  { label: "Hotspot", tabs: ["Hotspot", "Captive Portal", "Site blocking", "Pause Internet"] },
  { label: "Usage", tabs: ["Data Usage", "Reports"] },
  { label: "Setup", tabs: ["Multi-WAN", "Advanced"] },
];
const TAB_LABEL: Partial<Record<Tab, string>> = { "System Information": "Overview", "Assigned Agents": "Agents" };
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

  const { routers, routerEnabled, agents, users, startRouterTask, businessLocations, accessPoints } = useDashboard();
  const { control } = useRouterControl(decodedIp, 5000);
  const router = routers.find((r) => r.ip === decodedIp);

  const isUnpaid = useRouterLocks();
  const access = useAccess();
  const me = useMe();
  const mapOn = canUse(me, "network-map");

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
              : searchParams.get("tab") === "site-blocking"
                ? "Site blocking"
              : searchParams.get("tab") === "map"
                ? "Network Map"
              : searchParams.get("tab") === "signal"
                ? "Signal"
              : "System Information",
  );
  const [setupNotice, setSetupNotice] = useState(setupDone);
  const [giveUp, setGiveUp] = useState(false);
  const site = router?.siteId ? businessLocations.find((s) => s.id === router.siteId) : undefined;
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreRect, setMoreRect] = useState<DOMRect | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  // The routers list's "Notification Contacts" action links here with ?action=notifications.
  const [notifModalOpen, setNotifModalOpen] = useState(searchParams.get("action") === "notifications");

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

  // Not paid: only this router is closed. It can be paid for here; nothing else can be done on it.
  if (isUnpaid(router.ip)) {
    return (
      <section className="w-full">
        <Link href="/dashboards/configuration/routers" className="mb-4 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-muted hover:bg-soft hover:text-ink">
          ← Routers
        </Link>
        <h1 className="mb-4 truncate text-xl font-black text-ink md:text-2xl">{router.name}</h1>
        <UnpaidRouterPanel access={access?.routers?.find((r) => r.ip === router.ip)} />
      </section>
    );
  }

  // Ruijie gateways have none of the MikroTik tabs (check-in, WinBox, setup script).
  if (isDeviceBrand(router.vendor)) return <BrandRouterView router={router} initialTab={searchParams.get("tab")} />;

  const live = routerLiveStatus(router, control[router.ip], routerEnabled);
  const isEnabled = live === "Online";
  const health = routerHealth(router, live, accessPoints, routers);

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
                <HealthTag
                  testId="router-status"
                  level={health.level}
                  label={health.level === "good" ? "Online" : live === "Disabled" ? "Disabled" : health.label}
                  reasons={health.reasons}
                />
                {live === "Online" && <RouterSince online control={control[router.ip]} />}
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
                {router.winboxAddress && router.remoteAccessEnabled && <span className="font-mono">WinBox {String(router.winboxAddress)}</span>}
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
      </header>

      {/* What needs a look while the router is working (offline has its own banner below). */}
      {live === "Online" && (health.level === "warning" || health.level === "problem") && (
        <div
          data-testid="router-attention"
          className="mb-4 rounded-xl border px-4 py-3 text-sm"
          style={health.level === "warning" ? { borderColor: "#fcd34d", background: "#fffbeb", color: "#92400e" } : { borderColor: "#fca5a5", background: "#fef2f2", color: "#991b1b" }}
        >
          <p className="flex items-center gap-2 font-bold">
            <StatusLight level={health.level} size={8} />
            {health.level === "warning" ? "Needs attention" : "Problem on this router"}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-9">
            {health.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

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

      {tab !== "Data Usage" && (() => {
        // Customers on this router: online = using it now, offline = connected but logged out / away.
        const away = new Set((((router as { awayUsers?: string[] }).awayUsers) ?? []).map((u) => u.toUpperCase()));
        const users = (router.liveUsers ?? []).map((u) => u.toUpperCase());
        const offline = users.filter((u) => away.has(u)).length;
        return (
          <RouterUsageStrip
            routerIp={router.ip}
            onOpen={() => setTab("Data Usage")}
            routerOnline={live === "Online"}
            usersOnline={users.length - offline}
            usersOffline={offline}
          />
        );
      })()}

      {/* Tabs: one compact row, grouped (Overview · Hotspot · Usage · Setup) */}
      <nav className="mb-6 overflow-x-auto" aria-label="Router sections" data-testid="router-tabs">
        <div className="inline-flex min-w-max items-center gap-0.5 rounded-xl bg-soft p-1">
          {TAB_GROUPS.map((group, gi) => (
            <div key={group.label} role="group" aria-label={group.label} className="flex items-center gap-0.5">
              {gi > 0 && <span className="mx-1 h-4 w-px bg-line-strong" aria-hidden />}
              {group.tabs.filter((t) => t !== "Network Map" || mapOn).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  aria-current={tab === t ? "page" : undefined}
                  style={{ fontSize: "12.5px" }}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 font-medium transition ${
                    tab === t ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:bg-surface/60 hover:text-ink"
                  }`}
                >
                  {TAB_LABEL[t] ?? t}
                </button>
              ))}
            </div>
          ))}
        </div>
      </nav>

      {tab === "System Information" && (
        <div className="space-y-6">
          <SystemInformationTab router={router} isEnabled={isEnabled} connectedUserCount={router.clients ?? connectedUsers.length} />
          <RouterLoginsCard router={router} />
        </div>
      )}

      {tab === "Hotspot" && (
        <div className="space-y-6">
          {/* This router's own Wi-Fi / hotspot settings. The rules every router shares are on the Routers list page. */}
          <OpenPortsCard router={router} />
          <RouterCaptivePortalPanel router={router} section="hotspot" />
          <Link
            href="/dashboards/configuration/routers?settings=1"
            className="flex items-center justify-between rounded-2xl border border-line bg-surface px-5 py-4 text-sm font-semibold text-ink hover:bg-soft"
          >
            <span>Voucher codes, devices &amp; sessions, PPPoE sign-up and tethering are shared by all routers.</span>
            <span className="shrink-0">Settings for all routers →</span>
          </Link>
        </div>
      )}
      {tab === "Pause Internet" && <PauseInternetPanel key={router.ip} router={router} />}
      {tab === "Captive Portal" && <RouterCaptivePortalPanel router={router} section="portal" />}

      {tab === "Site blocking" && <SiteBlockingPanel key={router.ip} routerIp={router.ip} />}

      {tab === "Data Usage" && <DataUsageTab router={router} />}

      {tab === "Reports" && <ReportsTab router={router} />}

      {tab === "Internet Users" && (
        <InternetUsersTab names={router.liveUsers ?? []} routerIp={router.ip} />
      )}

      {tab === "Signal" && <RouterSignalTab ip={router.ip} />}
      {tab === "Network Map" && mapOn && <NetworkMapPanel ip={router.ip} name={router.name} />}
      {tab === "Access Points" && <DetectedAccessPoints router={router} />}
      {tab === "Assigned Agents" && <AccessPointsTab assignedAgents={assignedAgents} />}

      {tab === "Multi-WAN" && <MultiWanTab router={router} />}

      {tab === "Logs" && <RouterLogsTab router={router} />}

      {tab === "Advanced" && <RouterSettingsTab router={router} />}

      <RouterConfirmDialog dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />

      {notifModalOpen && (
        <NotificationContactsModal
          router={router}
          onClose={() => {
            setNotifModalOpen(false);
            // Drop ?action=notifications so a reload does not open it again.
            const url = new URL(window.location.href);
            if (url.searchParams.has("action")) {
              url.searchParams.delete("action");
              window.history.replaceState(window.history.state, "", url.toString());
            }
          }}
        />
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
    <span data-testid="router-last-online" title={Number.isFinite(t) ? dateTimeText(t) : undefined} className="text-xs font-semibold text-muted">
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
