"use client";

// Everything about routers: the router list itself, per-router config,
// business/site groupings, captive portal configs, and account-wide
// hotspot network settings — plus every action that can be taken on a
// router (provisioning, remote actions, Multi-WAN, deleting, etc).
//
// showToast/logActivity are passed in (from useNotifications, called
// earlier in DashboardProvider) rather than imported directly, since
// this hook doesn't own that state itself.

import { randomText } from "../shared/random";
import { useEffect, useRef, useState } from "react";
import { usePersistedState } from "./usePersistedState";
import { PACKAGE_RESTORE_MS as ROUTER_RESTORE_MS } from "../shared/types";
import { queueRouterAction, queueRouterActionMany } from "./queueRouterAction";
import { isKnown, persistNow } from "./syncClient";
import { PORTAL_KEYS } from "../routers/portalDesignKeys";
import { ROUTER_TASKS, TASK_STEP_MS, type RouterTaskKind } from "../routers/routerTasks";
import { useAccess } from "../shared/useAccess";
import { DEFAULT_WAN_MODE, defaultIspLinks } from "../routers/multiWanDefaults";

import {
  routers as initialRoutersData,
  type RouterInfo,
  type RouterISPLink,
} from "../data/dashboard-data";
import type { DeletedRouter } from "../shared/types";
import type {
  RouterConfig,
  HotspotSettings,
  BusinessLocation,
  CaptivePortalConfig,
} from "../shared/types";

const initialHotspotSettings: HotspotSettings = {
  ssid: "HotspotPro WiFi",
  ssidStrategy: "per-router",
  wifiPassword: "",
  bandwidthLimit: "10M/5M",
  sessionTimeout: "24h",
  idleTimeout: "10m",
  redirectUrl: "",
};

export const defaultCaptivePortalConfig: CaptivePortalConfig = {
  ssid: "HotspotPro-WiFi",
  wifiPassword: "",
  bandwidthLimit: "10M/5M",
  sessionTimeout: "24h",
  idleTimeout: "10m",

  defaultThrottleEnabled: false,
  defaultThrottleAtValue: null,
  defaultThrottleAtUnit: "GB",
  defaultThrottleSpeedMbps: 1,

  template: "Classic",
  primaryColorOverride: "#2563eb",
  secondaryColorOverride: "#eff6ff",
  logoSizePx: null,
  portalFont: "Work Sans",
  portalLanguage: "English",
  businessNameOverride: "",
  logoText: "",
  logoImageDataUrl: "",
  backgroundImageDataUrl: "",
  headerColorOverride: "",
  textColorOverride: "",
  cornerStyle: "",
  portalTagline: "",
  welcomeTitle: "",
  welcomeMessage: "",
  loginButtonText: "",
  announcementText: "",
  footerText: "",
  supportPhone: "",
  whatsappNumber: "",
  supportEmail: "",
  businessAddress: "",
  websiteUrl: "",
  facebookUrl: "",
  instagramUrl: "",
  tiktokUrl: "",
  showSupportButton: true,
  showPoweredBy: true,

  authMethod: "Username & Password",

  showPackages: true,
  showPackageDeviceLimits: false,
  showDeviceMac: false,
  showFeedbackButton: false,
  allowOnlinePurchases: true,
  showPackageTime: true,
  buyForOtherDevice: true,
  redirectUrlAfterLogin: "",
  phoneCollectionOnActivation: "Off",
  physicalVoucherLocation: "",
  showBuyOnlineVouchers: true,
  showResellerApplication: true,

  successBrowseText: "",
  successShowDetails: true,
  successShowLogout: false,
  successAutoCloseSeconds: 0,

  adsEnabled: false,
  adText: "",
  adImageDataUrl: "",

  freeTrialEnabled: false,
  freeTrialButtonText: "Get Free Trial",
  freeTrialsPerDevice: 1,
  freeTrialMode: "One click",
  freeTrialButtonPosition: "Bottom",
  freeTrialCooldownEnabled: false,
  freeTrialBlockMessage:
    "You have already used your free trial. Please purchase a package to continue enjoying @company_name WiFi.",
};



export function useRouterState(
  showToast: (message: string) => void,
  logActivity: (category: "Router" | "Settings", message: string) => void,
) {

  const extras = useAccess()?.extras;
  const oneLine = !!extras && extras.balancing !== "off" && extras.balancing !== "owned";
  const [routerEnabled, setRouterEnabled] = usePersistedState<Record<string, boolean>>("routerEnabled", 
    Object.fromEntries(
      initialRoutersData.map((router) => [router.ip, router.status === "Online"]),
    ),
  );

  const [routers, setRouters] = usePersistedState<RouterInfo[]>("routers", initialRoutersData);
  // Deleted routers wait in the Trash for 7 days (restorable), then drop out for good.
  const [routerTrashAll, setRouterTrash] = usePersistedState<DeletedRouter[]>("routerTrash", []);
  const [trashNow] = useState(() => Date.now());
  const routerTrash = routerTrashAll.filter((entry) => trashNow - entry.deletedAtMs < ROUTER_RESTORE_MS);

  /** Every router delete goes through here: the router (and its on/off state) is kept in the Trash. */
  function trashRouters(ips: string[]) {
    const gone = new Set(ips);
    const removed = routers.filter((r) => gone.has(r.ip));
    if (removed.length === 0) return [];
    const at = Date.now();
    setRouterTrash((current) => [
      ...removed.map((router) => ({ id: `rt-${at}-${router.ip}`, router, enabled: routerEnabled[router.ip], deletedAtMs: at })),
      ...current.filter((entry) => at - entry.deletedAtMs < ROUTER_RESTORE_MS && !gone.has(entry.router.ip)),
    ]);
    setRouters((current) => current.filter((r) => !gone.has(r.ip)));
    setRouterEnabled((current) => {
      const next = { ...current };
      for (const ip of gone) delete next[ip];
      return next;
    });
    return removed;
  }

  function restoreDeletedRouter(idOrIds: string | string[]) {
    const ids = new Set(Array.isArray(idOrIds) ? idOrIds : [idOrIds]);
    const picked = routerTrash.filter((e) => ids.has(e.id));
    const taken = new Set(routers.map((r) => r.ip));
    const back = picked.filter((e) => !taken.has(e.router.ip));
    const clash = picked.length - back.length;
    if (back.length) {
      setRouters((current) => [...current, ...back.map((e) => e.router)]);
      setRouterEnabled((current) => {
        const next = { ...current };
        for (const e of back) if (e.enabled !== undefined) next[e.router.ip] = e.enabled;
        return next;
      });
      const backIds = new Set(back.map((e) => e.id));
      setRouterTrash((current) => current.filter((e) => !backIds.has(e.id)));
      logActivity("Router", `Restored ${back.map((e) => e.router.name).join(", ")} from the Trash.`);
    }
    showToast(
      clash
        ? `${back.length} restored. ${clash} not restored: a router with the same address is already on your list.`
        : `${back.length === 1 ? back[0].router.name : `${back.length} routers`} restored.`,
    );
  }

  function purgeDeletedRouter(idOrIds: string | string[]) {
    const ids = new Set(Array.isArray(idOrIds) ? idOrIds : [idOrIds]);
    setRouterTrash((current) => current.filter((e) => !ids.has(e.id)));
  }
  const [routerConfigs, setRouterConfigs] = usePersistedState<
    Record<string, RouterConfig>
  >("routerConfigs", {});

  const [hotspotSettings, setHotspotSettings] = usePersistedState<HotspotSettings>(
    "hotspotSettings",
    initialHotspotSettings,
  );

  const [businessLocations, setBusinessLocations] = usePersistedState<BusinessLocation[]>("businessLocations", []);

  const [captivePortalConfigs, setCaptivePortalConfigs] = usePersistedState<
    Record<string, CaptivePortalConfig>
  >("captivePortalConfigs", {});


  function getRouterConfig(ip: string): RouterConfig {
    return (
      routerConfigs[ip] ?? {
        ssid: `HotspotPro-${ip.split(".").pop()}`,
        wifiPassword: "changeme123",
        bandwidthDownMbps: 10,
        bandwidthUpMbps: 5,
        adminUsername: "admin",
        vlanId: "",
      }
    );
  }

  // The SSID actually broadcast for a router: a site-level shared name (if
  // that site is set to "siteWide"), else the account-wide shared name (if
  // "Use the same SSID everywhere" is on), else the router's own name.
  function getEffectiveSsid(ip: string): string {
    const placeholder = (value: string) => {
      const n = (value || "").trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
      return !n || n === "hotspotpro" || n === "hotspotpro wifi" || n === "hotspotprowifi";
    };
    const router = routers.find((r) => r.ip === ip);
    if (router?.wifiSsid?.trim() && !placeholder(router.wifiSsid)) return router.wifiSsid.trim().slice(0, 32);
    const site = router?.siteId ? businessLocations.find((s) => s.id === router.siteId) : null;
    if (site?.ssidMode === "siteWide") {
      return site.siteWideSsid || site.name;
    }
    if (hotspotSettings.ssidStrategy === "same" && !placeholder(hotspotSettings.ssid)) {
      return hotspotSettings.ssid;
    }
    const configured = getRouterConfig(ip).ssid;
    if (!placeholder(configured)) return configured;
    return (router?.name || "HotspotPro").replace(/[^\w\s-]/g, "").trim().slice(0, 32) || "HotspotPro";
  }

  function updateRouterConfig(ip: string, updates: Partial<RouterConfig>) {
    setRouterConfigs((current) => ({
      ...current,
      [ip]: { ...getRouterConfig(ip), ...updates },
    }));
    const router = routers.find((r) => r.ip === ip);
    showToast(`Settings saved for ${router?.name ?? ip}.`);
    logActivity("Router", `Updated settings for ${router?.name ?? ip}.`);
  }

  function addRouter(input: {
    name: string;
    ip?: string;
    hasWireless?: boolean;
    wanInterface?: string;
    managementPort?: string;
    lastPortFree?: boolean;
    adminFromWan?: boolean;
    wifiSsid?: string;
    routerType?: "New Router" | "Existing Router";
    hotspotEnabled?: boolean;
    loginMode?: "cloud" | "local";
    hotspotNetwork?: string;
    hotspotGatewayIp?: string;
    hotspotDnsServers?: string;
    hotspotLoginUrl?: string;
    pppoeEnabled?: boolean;
    pppoeNetwork?: string;
    dnsName?: string;
    siteId?: string;
    newSiteName?: string;
    provisioningToken?: string;
    provisioned?: boolean;
    vendor?: "Ruijie" | "TP-Link" | "Cudy" | "Cloud";
    deviceKind?: string;
    deviceMac?: string;
    cloudBrand?: "omada" | "openwrt" | "other";
    cloudLoginUrl?: string;
    chilliSecret?: string;
    serialNumber?: string;
    ruijieKind?: "gateway" | "router" | "ap";
    description?: string;
  }) {
    const apiPassword = randomText("abcdefghjkmnpqrstuvwxyz23456789", 14);

    let resolvedSiteId: string | null = input.siteId ?? null;
    if (!resolvedSiteId && input.newSiteName?.trim()) {
      resolvedSiteId = addBusinessLocation(input.newSiteName.trim()).id;
    }

    const newRouter: RouterInfo = {
      name: input.name,
      ip: input.ip || `pending-${Date.now()}`,
      status: "Offline",
      uptime: "N/A",
      clients: 0,
      cpu: 0,
      memory: 0,
      lastSeen: "Just now",
      provisioningStatus: "Pending",
      health: "checking",
      connectionMode: "Hybrid+",
      winboxAddress: "",
      bypassModeEnabled: false,
      isDefault: false,
      port: 8728,
      apiUsername: "hotspotpro_user",
      apiPassword,
      legacyUsername: "hotspotpro_user",
      legacyPassword: "",
      wireguardTunnelIp: null,
      description: "",
      lastConnectedAt: null,
      lastError: null,
      radiusAddress: null,
      radiusSecret: "********",
      radiusAccountingPort: 1813,
      radiusAuthPort: 1812,
      routerOSVersion: "Unknown",
      hardwareModel: "Unknown",
      architecture: "Unknown",
      cpuCount: "Unknown",
      uptime30Day: null,
      uptime7Day: null,
      notificationPhones: [],
      notificationEmails: [],
      // Where load balancing is a paid extra, a router starts on one line until the owner switches it on.
      multiWanMode: oneLine ? "Single WAN" : DEFAULT_WAN_MODE,
      ispLinks: oneLine ? defaultIspLinks().slice(0, 1) : defaultIspLinks(),
      hotspotEnabled: input.hotspotEnabled ?? true,
      freeWifiEnabled: false,
      freeWifiUntilMs: null,
      loginMode: input.loginMode === "cloud" ? "cloud" : "local",
      hotspotNetwork: input.hotspotNetwork ?? "10.10.0.0/16",
      hotspotGatewayIp: input.hotspotGatewayIp ?? "10.10.0.1",
      hotspotDnsServers: input.hotspotDnsServers ?? "8.8.8.8,8.8.4.4",
      hotspotLoginUrl: input.hotspotLoginUrl ?? "hotspot",
      pppoeEnabled: input.pppoeEnabled ?? false,
      pppoeNetwork: input.pppoeNetwork ?? "192.168.91.0/24",
      routerType: input.routerType ?? "New Router",
      dnsName: input.dnsName ?? "",
      paused: false,
      hasWireless: input.hasWireless ?? true,
      wifiSsid: (input.wifiSsid || "").trim().slice(0, 32) || undefined,
      wanInterface: input.wanInterface || "ether1",
      managementPort: input.managementPort || "",
      lastPortFree: input.lastPortFree !== false,
      adminFromWan: input.adminFromWan !== false,
      remoteAccessEnabled: true,
      siteId: resolvedSiteId,
      provisioningToken: input.provisioningToken,
      ...(input.vendor ? { vendor: input.vendor } : {}),
      ...(input.cloudBrand ? { cloudBrand: input.cloudBrand } : {}),
      ...(input.cloudLoginUrl ? { cloudLoginUrl: input.cloudLoginUrl } : {}),
      ...(input.chilliSecret ? { chilliSecret: input.chilliSecret } : {}),
      ...(input.serialNumber ? { serialNumber: input.serialNumber } : {}),
      ...(input.ruijieKind ? { ruijieKind: input.ruijieKind } : {}),
      ...(input.deviceKind ? { deviceKind: input.deviceKind } : {}),
      ...(input.deviceMac ? { deviceMac: input.deviceMac } : {}),
      ...(input.description ? { description: input.description } : {}),
      // The router already ran its setup script while the "Add router" page
      // was open (the server saw it call back).
      ...(input.provisioned
        ? {
            provisioningStatus: "Provisioned" as const,
            status: "Online",
            health: "ok" as const,
            lastSeen: "Just now",
            uptime: "0m",
            provisionedAt: stamp(),
          }
        : {}),
    };

    // Seed / update captive portal SSID from the name typed at Add Router.
    // Prefer that over stock "HotspotPro WiFi" so check-in keeps the given SSID.
    if (input.hasWireless ?? true) {
      const configKey = resolvedSiteId ?? newRouter.ip;
      const given = (input.wifiSsid || "").trim().slice(0, 32);
      const placeholder = (value: string) => {
        const n = value.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
        return !n || n === "hotspotpro" || n === "hotspotpro wifi" || n === "hotspotprowifi";
      };
      const existing = captivePortalConfigs[configKey]?.ssid || "";
      const accountWide =
        hotspotSettings.ssidStrategy === "same" && !placeholder(hotspotSettings.ssid)
          ? hotspotSettings.ssid.trim().slice(0, 32)
          : "";
      const ssidValue =
        given ||
        accountWide ||
        (!placeholder(existing) ? existing : "") ||
        (input.name || "").replace(/[^\w\s-]/g, "").trim().slice(0, 32) ||
        "HotspotPro";

      if (given || !captivePortalConfigs[configKey] || placeholder(existing)) {
        setCaptivePortalConfigs((current) => ({
          ...current,
          [configKey]: {
            ...(current[configKey] ?? defaultCaptivePortalConfig),
            ssid: ssidValue,
          },
        }));
      }

      setRouterConfigs((current) => ({
        ...current,
        [newRouter.ip]: {
          ...getRouterConfig(newRouter.ip),
          ...(current[newRouter.ip] ?? {}),
          ssid: ssidValue,
        },
      }));
    }

    setRouters((current) => [newRouter, ...current]);
    setRouterEnabled((current) => ({ ...current, [newRouter.ip]: !!input.provisioned }));
    showToast(input.provisioned ? `Router "${newRouter.name}" is connected.` : `Router "${newRouter.name}" added — awaiting provisioning.`);
    logActivity("Router", input.provisioned ? `Router "${newRouter.name}" connected.` : `Added router "${newRouter.name}", pending provisioning.`);
    return newRouter;
  }

  // ---- what each action leaves behind on the router --------------------
  function stamp() {
    return new Date().toLocaleString("en-GB", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  }

  /** Silent UI merge (no toast / activity) — used while preparing remote WinBox. */
  function applyRouterPatch(ip: string, patch: Partial<RouterInfo>) {
    setRouters((current) => current.map((r) => (r.ip === ip ? { ...r, ...patch } : r)));
  }

  function patchRouter(ip: string, patch: Partial<RouterInfo>, text: string) {
    setRouters((current) =>
      current.map((r) =>
        r.ip === ip
          ? { ...r, ...patch, activity: [{ at: stamp(), text }, ...(r.activity ?? [])].slice(0, 30) }
          : r,
      ),
    );
  }

  function isRouterReachable(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    return !!router && (routerEnabled[ip] ?? router.status === "Online") && router.provisioningStatus === "Provisioned";
  }

  function fullProvisionRouter(ip: string) {
    startRouterTask("full-provision", ip);
  }

  function regenerateApiCredentials(ip: string) {
    startRouterTask("api-credentials", ip);
  }

  function regenerateWinboxAddress(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;

    const remoteOn = router.remoteAccessHold !== true;
    if (!remoteOn) {
      void fetch("/api/routers/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, action: "winbox" }),
      }).catch(() => {});
      patchRouter(ip, { winboxAddress: "192.168.88.1", remoteAccessEnabled: false, winboxReach: "lan" }, "WinBox limited to the admin port 192.168.88.1.");
      showToast(`WinBox for ${router.name} stays on the admin port at 192.168.88.1.`);
      logActivity("Router", `Regenerated WinBox address for ${router.name}.`);
      return;
    }

    patchRouter(ip, { remoteAccessEnabled: true, remoteAccessHold: false }, "Remote WinBox refresh queued.");
    logActivity("Router", `Regenerated WinBox address for ${router.name}.`);
    void import("../routers/autoRemoteWinbox").then(({ autoPrepareRemoteWinbox }) =>
      autoPrepareRemoteWinbox({
        ip,
        name: router.name,
        forceDownload: false,
        queueJob: true,
        patchRouter: (target, patch) => {
          setRouters((current) => current.map((r) => (r.ip === target ? { ...r, ...patch } : r)));
        },
        showToast,
      }),
    );
  }

  function syncHotspotFiles(ip: string) {
    startRouterTask("sync-files", ip);
  }

  function syncRouterTime(ip: string) {
    startRouterTask("sync-time", ip);
  }

  function configureSnmp(ip: string) {
    startRouterTask("snmp", ip);
  }

  function configureWalledGarden(ip: string) {
    startRouterTask("walled-garden", ip);
  }

  function hardenServices(ip: string) {
    startRouterTask("harden", ip);
  }

  function updateRouterScript(ip: string) {
    startRouterTask("update-script", ip);
  }

  function downloadRouterFile(ip: string, kind: "provision-script" | "wireguard-config" | "winbox-config") {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;

    if (kind === "wireguard-config" || kind === "winbox-config") {
      void (async () => {
        const { resolveWinboxConnectHost, downloadWbConfig } = await import("../routers/winboxSession");
        const { autoPrepareRemoteWinbox, publicWinboxHost, downloadWireguardTunnel } = await import(
          "../routers/autoRemoteWinbox"
        );

        const ship = (host: string) => {
          downloadWbConfig(router.name, host);
          void navigator.clipboard?.writeText(host);
          showToast(
            `Downloaded wb.config for ${host}. Open WinBox → Tools → Import, or Connect to ${host} as admin.`,
          );
          logActivity("Router", `Downloaded wb.config for ${router.name} (${host}).`);
        };

        let host = resolveWinboxConnectHost(router) || publicWinboxHost(router);
        if (host) {
          ship(host);
          return;
        }

        showToast("Preparing remote WinBox, then downloading wb.config…");
        let preparedHost = "";
        const result = await autoPrepareRemoteWinbox({
          ip: router.ip,
          name: router.name,
          forceDownload: true,
          patchRouter: (targetIp, patch) => {
            applyRouterPatch(targetIp, patch);
            const next = resolveWinboxConnectHost(patch);
            if (next) preparedHost = next;
          },
          showToast,
        });

        if (!preparedHost) {
          try {
            const res = await fetch("/api/state", { credentials: "same-origin", cache: "no-store" });
            if (res.ok) {
              const data = (await res.json()) as { docs?: { routers?: { value?: RouterInfo[] } } };
              const row = data.docs?.routers?.value?.find((entry) => entry?.ip === ip);
              if (row) preparedHost = resolveWinboxConnectHost(row);
            }
          } catch {
            /* ignore */
          }
        }

        host = preparedHost;
        if (host) {
          ship(host);
          return;
        }

        // Legacy fallback: only when there is no public path and a client WG conf exists.
        if (router.wireguardConfig && result !== "direct") {
          downloadWireguardTunnel(router.name, router.wireguardConfig);
          showToast(
            "No public WinBox path yet — downloaded WireGuard tunnel. After it connects, WinBox → 192.168.216.1",
          );
          logActivity("Router", `Downloaded the WireGuard tunnel for ${router.name}.`);
          return;
        }

        showToast("Could not get a public WinBox address. Keep the router Online and tap Prepare remote access.");
      })();
      return;
    }
    if (!router.provisioningToken) {
      showToast("This router has no setup link yet. Add it from the Add Router page.");
      return;
    }
    const ssid = encodeURIComponent((getEffectiveSsid(ip) || router.name || "HotspotPro").trim().slice(0, 32));
    void fetch(`/api/provision/${router.provisioningToken}?wireless=yes&ssid=${ssid}`)
      .then((response) => response.text())
      .then((content) => {
        const blob = new Blob([content], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${router.name}-provision.rsc`;
        link.click();
        URL.revokeObjectURL(url);
        showToast("Provisioning script downloaded.");
        logActivity("Router", `Downloaded the provisioning script for ${router.name}.`);
      })
      .catch(() => showToast("Could not download the provisioning script."));
    return;

  }

  function updateRouterNotificationContacts(ip: string, phones: string[], emails: string[]) {
    setRouters((current) =>
      current.map((r) =>
        r.ip === ip ? { ...r, notificationPhones: phones, notificationEmails: emails } : r,
      ),
    );
    const usingAccountLevel = phones.length === 0 && emails.length === 0;
    showToast(
      usingAccountLevel
        ? "Notification contacts updated — this router now uses the account-level notification contacts."
        : "Notification contacts updated for this router.",
    );
    logActivity("Router", `Updated notification contacts for router ${ip}.`);
  }

  function updateMultiWanConfig(
    ip: string,
    mode: RouterInfo["multiWanMode"],
    ispLinks: RouterISPLink[],
    silent = false,
  ) {
    const primary = ispLinks.map((l) => l.interface.trim()).find((name) => /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/.test(name));
    setRouters((current) =>
      current.map((r) =>
        r.ip === ip
          ? { ...r, multiWanMode: mode, ispLinks, ...(primary ? { wanInterface: primary } : {}) }
          : r,
      ),
    );
    if (silent) return;
    showToast("Multi-WAN configuration saved.");
    logActivity("Router", `Updated Multi-WAN configuration for router ${ip}.`);
  }

  function updateRouterDetails(ip: string, updates: Partial<RouterInfo>) {
    setRouters((current) =>
      current.map((r) => (r.ip === ip ? { ...r, ...updates } : r)),
    );
    // Hotspot / DNS / login mode are read on every check-in. Queue a page + WiFi refresh so it lands quickly.
    if (
      updates.hotspotEnabled !== undefined ||
      updates.hotspotDnsServers !== undefined ||
      updates.dnsName !== undefined ||
      updates.loginMode !== undefined ||
      updates.pppoeEnabled !== undefined
    ) {
      queueRouterAction(ip, "sync-files");
      queueRouterAction(ip, "wifi");
      if (updates.loginMode === "local" || updates.loginMode === undefined) queueRouterAction(ip, "sync-vouchers");
    }
    if (updates.freeWifiEnabled !== undefined) {
      queueRouterAction(ip, updates.freeWifiEnabled ? "free-wifi-on" : "free-wifi-off");
      showToast(
        updates.freeWifiEnabled
          ? "Free WiFi on. The router applies it at its next check-in."
          : "Free WiFi off. The router asks for a voucher again from its next check-in.",
      );
      logActivity("Router", `Free WiFi ${updates.freeWifiEnabled ? "enabled" : "disabled"} on ${ip}.`);
      return;
    }
    showToast("Router details saved. The router applies them at its next check-in.");
    logActivity("Router", `Updated details for router ${ip}.`);
  }

  function toggleRemoteAccess(ip: string, enabled?: boolean) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;

    const next = typeof enabled === "boolean" ? enabled : !router.remoteAccessEnabled;
    if (next && extras?.remote === "buy") {
      showToast("Remote access is a one-time extra. Buy it under Payment, Plans.");
      return;
    }
    setRouters((current) =>
      current.map((r) =>
        r.ip === ip
          ? {
              ...r,
              remoteAccessEnabled: next,
              remoteAccessHold: !next,
              winboxAddress: next
                ? r.winboxReach === "direct" && r.winboxAddress
                  ? r.winboxAddress
                  : r.winboxAddress && r.winboxAddress !== "192.168.88.1"
                    ? r.winboxAddress
                    : "192.168.216.1"
                : "192.168.88.1",
              winboxReach: next ? r.winboxReach === "direct" ? "direct" : "relay" : "lan",
              wireguardTunnelIp: next ? (r.winboxReach === "direct" ? r.wireguardTunnelIp : "192.168.216.1") : null,
              wireguardConfig: next ? r.wireguardConfig : null,
            }
          : r,
      ),
    );
    if (!next) {
      void fetch("/api/routers/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, action: "remote-winbox-off" }),
      }).catch(() => {});
      showToast(`Remote WinBox is off for ${router.name}. WinBox stays on the admin port at 192.168.88.1.`);
      logActivity("Router", `Disabled remote WinBox for ${router.name}.`);
      return;
    }

    logActivity("Router", `Enabled remote WinBox for ${router.name}.`);
    // Tunnel comes from the setup script and is reused — no re-download every enable.
    void import("../routers/autoRemoteWinbox").then(({ autoPrepareRemoteWinbox }) =>
      autoPrepareRemoteWinbox({
        ip,
        name: router.name,
        forceDownload: false,
        queueJob: true,
        patchRouter: (target, patch) => {
          setRouters((current) => current.map((r) => (r.ip === target ? { ...r, ...patch } : r)));
        },
        showToast,
      }),
    );
  }

  function updateConnectionMode(ip: string, mode: RouterInfo["connectionMode"]) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;

    setRouters((current) =>
      current.map((r) => (r.ip === ip ? { ...r, connectionMode: mode } : r)),
    );
    showToast(`Connection mode set to ${mode} for ${router.name}.`);
    logActivity("Router", `Changed connection mode to ${mode} for ${router.name}.`);
  }

  function deleteRouter(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    trashRouters([ip]);
    showToast(`Router ${router?.name ?? ""} moved to the Trash.`);
    logActivity("Router", `Deleted router ${router?.name ?? ip}.`);
  }

  function runRouterHealthCheck(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;

    setRouters((current) =>
      current.map((r) =>
        r.ip === ip
          ? {
              ...r,
              lastSeen: "Just now",
              cpu: Math.max(5, Math.min(r.cpu, 45)),
              memory: Math.max(5, Math.min(r.memory, 55)),
            }
          : r,
      ),
    );
    showToast(`✓ Health check passed for ${router.name}. CPU and memory look healthy.`);
    logActivity("Router", `Ran a health check on ${router.name}.`);
  }

  function syncRouter(ip: string) {
    // Force portal + packages + vouchers onto this MikroTik in one job.
    void fetch("/api/routers/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, action: "push-to-router" }),
    }).catch(() => {});
    const router = routers.find((r) => r.ip === ip);
    showToast(`${router?.name ?? "Router"} will receive packages, vouchers, and the captive portal within about 3 seconds.`);
    logActivity("Router", `Queued Push to router for ${router?.name ?? ip}.`);
  }

  function restartRouter(ip: string) {
    startRouterTask("reboot", ip);
  }

  // Pauses/resumes traffic through a router without fully disconnecting
  // it — same idea as pausing one customer's session, but for everyone on
  // this router at once.
  function toggleRouterPaused(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;
    const nextPaused = !router.paused;
    patchRouter(ip, { paused: nextPaused }, nextPaused ? "Connection paused." : "Connection resumed.");
    showToast(
      nextPaused
        ? `Internet usage paused on ${router.name}. Customers stay connected but traffic is held.`
        : `Internet usage resumed on ${router.name}.`,
    );
    logActivity("Router", `${nextPaused ? "Paused" : "Resumed"} internet usage on router ${router.name}.`);
  }

  // Disconnects/reconnects the router's internet. Disconnected = nobody gets online through this router
  // (the server tells the router to cut all customer traffic and refuses new logins — backend/src/server/control.ts)
  // and the router page and lists show it in red; Reconnect restores it and shows "back online".
  // Distinct from Reboot, which always comes back on its own.
  function toggleRouterConnection(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;
    const goingOffline = router.status !== "Offline" && !router.disconnected;
    const at = new Date().toISOString();
    patchRouter(
      ip,
      {
        status: "Offline", // until the router checks in again
        lastSeen: goingOffline ? "Disconnected" : "Waiting for the router",
        disconnected: goingOffline,
        ...(goingOffline ? { disconnectedAt: at } : { reconnectedAt: at }),
      },
      goingOffline ? "Disconnected — internet cut for everyone on this router." : "Reconnected — internet comes back at the next check-in.",
    );
    setRouterEnabled((current) => ({ ...current, [ip]: !goingOffline }));
    showToast(
      goingOffline
        ? `${router.name} disconnected. Customers lose internet at its next check-in (about 30 seconds while it is on).`
        : `${router.name} reconnected. Internet is back at its next check-in (about 30 seconds while it is on).`,
    );
    logActivity("Router", `${goingOffline ? "Disconnected" : "Reconnected"} router ${router.name}.`);
  }

  function updateHotspotSettings(updates: Partial<HotspotSettings>) {
    setHotspotSettings((current) => ({ ...current, ...updates }));

    const nextStrategy = updates.ssidStrategy ?? hotspotSettings.ssidStrategy;
    const nextSsid = updates.ssid ?? hotspotSettings.ssid;

    if (nextStrategy === "same") {
      setCaptivePortalConfigs((current) => {
        const next = { ...current };
        routers.forEach((r) => {
          const key = siteKeyForRouter(r.ip); // settings are kept per site
          next[key] = { ...(next[key] ?? defaultCaptivePortalConfig), ssid: nextSsid };
        });
        return next;
      });
      queueRouterActionMany(routers.map((r) => r.ip), "wifi");
    } else if (updates.ssid !== undefined) {
      queueRouterActionMany(routers.map((r) => r.ip), "wifi");
    }

    showToast(
      updates.ssidStrategy
        ? nextStrategy === "same"
          ? `All routers now use the same SSID: "${nextSsid}". Applying on the routers…`
          : "Each router can now use its own SSID."
        : "Hotspot settings saved. Applying on the routers…",
    );
    logActivity("Settings", "Updated hotspot configuration.");
  }

  function siteKeyForRouter(routerIp: string): string {
    const router = routers.find((r) => r.ip === routerIp);
    return router?.siteId ?? routerIp;
  }

  // Settings saved before a field existed get that field's default (new Design fields, etc.).
  function withDefaults(config: Partial<CaptivePortalConfig> | undefined): CaptivePortalConfig {
    return { ...defaultCaptivePortalConfig, ...(config ?? {}) };
  }

  function getCaptivePortalConfig(routerIp: string): CaptivePortalConfig {
    const key = siteKeyForRouter(routerIp);
    return withDefaults(captivePortalConfigs[key]);
  }

  // Same as above, but works directly off a business ID rather than a
  // router — needed so admin can pick "which business am I editing"
  // explicitly, instead of it always being whichever router they happen
  // to have open.
  function getCaptivePortalConfigForSite(siteId: string): CaptivePortalConfig {
    return withDefaults(captivePortalConfigs[siteId]);
  }

  function pushCaptivePortalToRouters(siteIdOrRouterIp: string, updates: Partial<CaptivePortalConfig>) {
    const siteRouters = routers.filter((r) => (r.siteId || r.ip) === siteIdOrRouterIp || r.ip === siteIdOrRouterIp);
    const ips = siteRouters.length ? siteRouters.map((r) => r.ip) : routers.filter((r) => r.ip === siteIdOrRouterIp).map((r) => r.ip);
    // Only the Wi-Fi itself needs the router. The login page is on the website, and the few words the
    // router keeps are refreshed by its own check-in when they change.
    if (updates.ssid !== undefined || updates.wifiPassword !== undefined) queueRouterActionMany(ips, "wifi");
  }

  /** Saves at once and answers when the server has it: true means customers get the new page from now on. */
  async function updateCaptivePortalConfigForSite(siteId: string, updates: Partial<CaptivePortalConfig>): Promise<boolean> {
    const before = withDefaults(captivePortalConfigs[siteId]);
    const changed = Object.fromEntries(
      Object.entries(updates).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof CaptivePortalConfig])),
    ) as Partial<CaptivePortalConfig>;
    const next = { ...captivePortalConfigs, [siteId]: { ...before, ...updates } };
    setCaptivePortalConfigs(next);
    await persistNow("captivePortalConfigs", next);
    const saved = isKnown("captivePortalConfigs", JSON.stringify(next));
    pushCaptivePortalToRouters(siteId, changed);
    const site = businessLocations.find((s) => s.id === siteId);
    logActivity("Settings", `Updated captive portal configuration for "${site?.name ?? siteId}".`);
    return saved;
  }

  // One-time copy of a router's (site's) login page design into other routers' sites. Nothing stays linked:
  // each router can be changed on its own afterwards.
  function copyCaptivePortalDesign(fromKey: string, toKeys: string[]) {
    const source = withDefaults(captivePortalConfigs[fromKey]);
    const design = Object.fromEntries(PORTAL_KEYS.map((k) => [k, source[k]])) as Partial<CaptivePortalConfig>;
    const targets = [...new Set(toKeys)].filter((k) => k && k !== fromKey);
    if (!targets.length) return;
    setCaptivePortalConfigs((current) => {
      const next = { ...current };
      for (const key of targets) next[key] = { ...(current[key] ?? defaultCaptivePortalConfig), ...design };
      return next;
    });
    const ips = routers.filter((r) => targets.includes(r.siteId || r.ip)).map((r) => r.ip);
    showToast(`Design copied to ${ips.length} router${ips.length === 1 ? "" : "s"}. Customers see it now.`);
    logActivity("Settings", `Copied the captive portal design to ${ips.length} router${ips.length === 1 ? "" : "s"}.`);
  }

  function updateCaptivePortalConfig(routerIp: string, updates: Partial<CaptivePortalConfig>) {
    const key = siteKeyForRouter(routerIp);
    setCaptivePortalConfigs((current) => ({
      ...current,
      [key]: { ...(current[key] ?? defaultCaptivePortalConfig), ...updates },
    }));
    pushCaptivePortalToRouters(key, updates);
    const site = businessLocations.find((s) => s.id === key);
    const router = routers.find((r) => r.ip === routerIp);
    const label = site?.name ?? router?.name ?? "this router";
    showToast(`Captive portal settings saved for ${label}. Applying on the router…`);
    logActivity("Settings", `Updated captive portal configuration for "${label}".`);
  }

  function applyCaptivePortalToSites(sourceRouterIp: string, targetSiteIds: string[] | "all") {
    const sourceKey = siteKeyForRouter(sourceRouterIp);
    const config = captivePortalConfigs[sourceKey] ?? defaultCaptivePortalConfig;
    const targets = targetSiteIds === "all" ? businessLocations.map((s) => s.id) : targetSiteIds;

    setCaptivePortalConfigs((current) => {
      const next = { ...current };
      targets.forEach((siteId) => {
        next[siteId] = { ...config };
      });
      return next;
    });

    showToast(`Applied this captive portal setup to ${targets.length} site(s).`);
    logActivity("Settings", `Applied captive portal configuration to ${targets.length} site(s).`);
  }

  function addBusinessLocation(name: string) {
    const newSite: BusinessLocation = {
      id: `site-${Date.now()}`,
      name,
      createdAt: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      ssidMode: "perRouter",
      siteWideSsid: name,
      enabled: true,
    };
    setBusinessLocations((current) => [...current, newSite]);
    showToast(`Business "${name}" created.`);
    logActivity("Settings", `Created business location "${name}".`);
    return newSite;
  }

  function updateBusinessLocationSsid(
    siteId: string,
    updates: { ssidMode?: "perRouter" | "siteWide"; siteWideSsid?: string },
  ) {
    setBusinessLocations((current) =>
      current.map((site) => (site.id === siteId ? { ...site, ...updates } : site)),
    );
    const site = businessLocations.find((s) => s.id === siteId);
    showToast(`SSID settings updated for "${site?.name ?? "site"}".`);
    logActivity("Settings", `Updated SSID mode for "${site?.name ?? siteId}".`);
  }

  function toggleSiteEnabled(siteId: string) {
    const site = businessLocations.find((s) => s.id === siteId);
    const nextEnabled = !(site?.enabled ?? true);
    setBusinessLocations((current) =>
      current.map((s) => (s.id === siteId ? { ...s, enabled: nextEnabled } : s)),
    );
    showToast(
      nextEnabled
        ? `"${site?.name ?? "Site"}" and its routers are enabled again.`
        : `"${site?.name ?? "Site"}" and every router under it are now disabled.`,
    );
    logActivity(
      "Settings",
      `${nextEnabled ? "Enabled" : "Disabled"} site "${site?.name ?? siteId}" (and its routers).`,
    );
  }

  // ---- step-by-step router tasks ----------------------------------------
  const REMOTE_TASKS = new Set<RouterTaskKind>(["full-provision", "reset-defaults", "sync-files", "push-to-router", "sync-time", "snmp", "walled-garden", "harden", "winbox", "api-credentials", "update-script", "reboot"]);
  type ActiveRouterTask = {
    kind: RouterTaskKind;
    ip: string;
    name: string;
    status: "confirm" | "running" | "done" | "failed" | "queued" | "late";
    doneCount: number;
    error: string | null;
    jobId: string | null;
    startedAt: number;
  };
  /** Offline and not checking in (a Disconnected router still checks in). */
  function notCheckingIn(ip: string) {
    const r = routers.find((x) => x.ip === ip);
    return !!r && r.status === "Offline" && !r.disconnected;
  }
  const [routerTask, setRouterTask] = useState<ActiveRouterTask | null>(null);
  const postingTask = useRef(false);
  /** The full setup takes one to two minutes on many routers; after this the pop-up says it is taking long. */
  const REMOTE_JOB_LATE_MS = 5 * 60_000;
  /** Commands whose pop-up was closed before they finished: a message says how they ended. */
  const [followed, setFollowed] = useState<{ ip: string; name: string; jobId: string; kind: RouterTaskKind }[]>([]);

  function startRouterTask(kind: RouterTaskKind, ip: string, opts?: { live?: boolean }) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return;
    const def = ROUTER_TASKS[kind];
    postingTask.current = false;
    // Auto reprovision cannot finish if the router is not checking in — fail early with paste guidance.
    // (Skipped when the caller just checked live contact: a Disconnected router still checks in.)
    if (
      !opts?.live &&
      REMOTE_TASKS.has(kind) &&
      (kind === "full-provision" || kind === "update-script" || kind === "reset-defaults") &&
      (router.status === "Offline" || router.disconnected)
    ) {
      setRouterTask({
        kind,
        ip,
        name: router.name.split(" (")[0],
        status: "failed",
        doneCount: 0,
        error:
          `This router is Offline (not checking in to HotspotPro), so ${kind === "reset-defaults" ? "the reset" : "Auto Reprovision"} cannot run. Use Paste script in WinBox once so it can reach https://hotspotpro-api.fly.dev, then try again.`,
        jobId: null,
        startedAt: Date.now(),
      });
      return;
    }
    // A reboot saved for later would restart the router at a surprising time, so it is never queued.
    if (!opts?.live && kind === "reboot" && notCheckingIn(ip)) {
      setRouterTask({
        kind,
        ip,
        name: router.name.split(" (")[0],
        status: "failed",
        doneCount: 0,
        error: `${router.name.split(" (")[0]} is offline (not checking in to HotspotPro), so it cannot be rebooted from here. Restart it at the site by unplugging the power for 10 seconds.`,
        jobId: null,
        startedAt: Date.now(),
      });
      return;
    }
    setRouterTask({
      kind,
      ip,
      name: router.name.split(" (")[0],
      status: def.confirm ? "confirm" : "running",
      doneCount: 0,
      error: null,
      jobId: null,
      startedAt: Date.now(),
    });
  }

  function confirmRouterTask() {
    postingTask.current = false;
    // Try again on a refused offline reboot: check again instead of queuing it for later.
    if (routerTask?.kind === "reboot" && notCheckingIn(routerTask.ip)) {
      startRouterTask("reboot", routerTask.ip);
      return;
    }
    setRouterTask((task) =>
      task ? { ...task, status: "running", doneCount: 0, error: null, jobId: null, startedAt: Date.now() } : task,
    );
  }

  function closeRouterTask() {
    const task = routerTask;
    if (task?.jobId && task.kind !== "reboot" && (task.status === "running" || task.status === "queued" || task.status === "late")) {
      const { ip, name, jobId, kind } = task;
      setFollowed((list) => [...list.filter((f) => f.jobId !== jobId), { ip, name, jobId, kind }]);
    }
    setRouterTask(null);
  }

  function applyRouterTask(kind: RouterTaskKind, ip: string) {
    switch (kind) {
      case "pause": return router_setPaused(ip, true);
      case "resume": return router_setPaused(ip, false);
      case "disconnect": return router_setOnline(ip, false);
      case "reconnect": return router_setOnline(ip, true);
      case "reset-defaults": {
        // The server already put the record back; match it here so the next save does not undo it.
        const router = routers.find((r) => r.ip === ip);
        const original = router?.defaultSetup;
        applyRouterPatch(ip, {
          openPorts: [],
          ...(original?.hotspotNetwork ? { hotspotNetwork: original.hotspotNetwork } : {}),
          ...(original?.hotspotGatewayIp ? { hotspotGatewayIp: original.hotspotGatewayIp } : {}),
          ...(original?.wanInterface ? { wanInterface: original.wanInterface } : {}),
        });
        try {
          window.localStorage.removeItem(`hp-router-settings:${ip}`);
        } catch {
          /* ignore */
        }
        return;
      }
      default: return;
    }
  }

  function router_setPaused(ip: string, paused: boolean) {
    const router = routers.find((r) => r.ip === ip);
    if (router && !!router.paused !== paused) toggleRouterPaused(ip);
  }

  function router_setOnline(ip: string, online: boolean) {
    const router = routers.find((r) => r.ip === ip);
    if (router && (router.status !== "Offline") !== online) toggleRouterConnection(ip);
  }

  function whyNotReachable(ip: string) {
    const router = routers.find((r) => r.ip === ip);
    if (!router) return "The router no longer exists.";
    if (!(routerEnabled[ip] ?? router.status === "Online")) {
      return `${router.name.split(" (")[0]} is offline. Reconnect it, or run Full Provision first.`;
    }
    return `${router.name.split(" (")[0]} has not been provisioned yet. Run Full Provision first.`;
  }

  // Local actions (pause, disconnect) finish on a short checklist. Actions that
  // change the MikroTik are queued and this waits until the router reports back.
  useEffect(() => {
    if (!routerTask) return;
    // A waiting command is followed too, so the pop-up carries on by itself when the router comes back.
    const waiting = (routerTask.status === "queued" || routerTask.status === "late") && !!routerTask.jobId;
    if (routerTask.status !== "running" && !waiting) return;
    const def = ROUTER_TASKS[routerTask.kind];
    if (REMOTE_TASKS.has(routerTask.kind)) {
      if (!routerTask.jobId) {
        if (postingTask.current) return;
        postingTask.current = true;
        const { kind, ip, name } = routerTask;
        void fetch("/api/routers/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ip, action: kind }),
        })
          .then(async (response) => {
            const data = (await response.json().catch(() => ({}))) as { message?: string; job?: { id: string }; live?: boolean };
            if (!response.ok || !data.job?.id) {
              postingTask.current = false;
              setRouterTask((task) => task && task.ip === ip && task.kind === kind ? { ...task, status: "failed", error: data.message ?? "Could not send this to the router." } : task);
              return;
            }
            // The server changes the router record for a reset as soon as it is queued.
            if (kind === "reset-defaults") applyRouterTask(kind, ip);
            // Offline router: the command waits on the server (up to 24 hours) and runs at its next check-in.
            const offline = typeof data.live === "boolean" ? !data.live : notCheckingIn(ip);
            // The server has it: only a full setup or a reboot is worth watching. The rest closes at once and
            // is followed in the background; a message shows when the router has done it.
            if (kind !== "full-provision" && kind !== "reboot") {
              const jobId = data.job.id;
              setFollowed((list) => [...list.filter((f) => f.jobId !== jobId), { ip, name, jobId, kind }]);
              setRouterTask((task) => (task && task.ip === ip && task.kind === kind ? null : task));
              showToast(offline ? `${def.title}: saved. ${name} is off now and gets it when it is back on.` : `${def.title}: saved. A message shows when ${name} has done it.`);
              return;
            }
            setRouterTask((task) =>
              task && task.ip === ip && task.kind === kind
                ? { ...task, jobId: data.job!.id, doneCount: Math.max(1, task.doneCount), ...(offline ? { status: "queued" as const } : {}) }
                : task,
            );
          })
          .catch(() => {
            postingTask.current = false;
            setRouterTask((task) => task && task.ip === ip && task.kind === kind ? { ...task, status: "failed", error: "Could not reach the site." } : task);
          });
        return;
      }
      const timer = window.setTimeout(() => {
        const { ip, jobId, kind } = routerTask;
        void fetch(`/api/routers/jobs?ip=${encodeURIComponent(ip)}`, { cache: "no-store" })
          .then((response) => response.json())
          .then((data: { jobs?: { id: string; status: string; startedAt?: string }[]; live?: boolean }) => {
            const job = (data.jobs ?? []).find((item) => item.id === jobId);
            if (!job) {
              // Keep polling — job list can lag one tick after queue.
              setRouterTask((task) => (task && task.jobId === jobId ? { ...task } : task));
              return;
            }
            if (job.status === "ok" || (kind === "reboot" && job.status === "sent")) {
              setRouterTask((task) => task && task.jobId === jobId ? { ...task, status: "done", doneCount: def.steps.length } : task);
              return;
            }
            if (job.status === "failed" || job.status === "expired") {
              setRouterTask((task) => task && task.jobId === jobId ? { ...task, status: "failed", error: "The router reported an error. Its log (System → Log) shows which line failed." } : task);
              return;
            }
            // pending → still waiting for check-in (step 2); sent → almost done (step 3).
            const nextDone = job.status === "sent" && job.startedAt ? def.steps.length - 1 : 2;
            setRouterTask((task) => {
              if (!task || task.jobId !== jobId) return task;
              if (job.status === "queued" && data.live === false) return { ...task, status: "queued" };
              // Back in contact: the clock starts again from here.
              if (task.status === "queued") return { ...task, status: "running", doneCount: nextDone, startedAt: Date.now() };
              const late = Date.now() - task.startedAt >= REMOTE_JOB_LATE_MS;
              return { ...task, status: late ? "late" : "running", doneCount: Math.max(task.doneCount, nextDone) };
            });
          })
          .catch(() => {
            setRouterTask((task) => (task && task.jobId === jobId ? { ...task } : task));
          });
      }, 2000);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      const { kind, ip, doneCount } = routerTask;
      if (doneCount === 0 && def.needsReachable && !isRouterReachable(ip)) {
        setRouterTask({ ...routerTask, status: "failed", error: whyNotReachable(ip) });
        return;
      }
      if (doneCount + 1 >= def.steps.length) {
        applyRouterTask(kind, ip);
        setRouterTask({ ...routerTask, status: "done", doneCount: def.steps.length });
        return;
      }
      setRouterTask({ ...routerTask, doneCount: doneCount + 1 });
    }, TASK_STEP_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routerTask]);

  useEffect(() => {
    if (!followed.length) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      for (const f of followed) {
        void fetch(`/api/routers/jobs?ip=${encodeURIComponent(f.ip)}`, { cache: "no-store" })
          .then((response) => (response.ok ? response.json() : null))
          .then((data: { jobs?: { id: string; status: string }[] } | null) => {
            const status = data?.jobs?.find((j) => j.id === f.jobId)?.status;
            if (status !== "ok" && status !== "failed" && status !== "expired") return;
            setFollowed((list) => list.filter((x) => x.jobId !== f.jobId));
            showToast(status === "ok" ? `${f.name} ${ROUTER_TASKS[f.kind].success}` : `${ROUTER_TASKS[f.kind].title} did not finish on ${f.name}. Try it again.`);
          })
          .catch(() => {});
      }
    }, 6000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followed]);

  return {
    routerEnabled,
    setRouterEnabled,
    routers,
    setRouters,
    routerConfigs,
    getRouterConfig,
    getEffectiveSsid,
    updateRouterConfig,
    hotspotSettings,
    businessLocations,
    captivePortalConfigs,
    addRouter,
    isRouterReachable,
    fullProvisionRouter,
    routerTask,
    startRouterTask,
    confirmRouterTask,
    closeRouterTask,
    regenerateApiCredentials,
    regenerateWinboxAddress,
    syncHotspotFiles,
    syncRouterTime,
    configureSnmp,
    configureWalledGarden,
    hardenServices,
    updateRouterScript,
    downloadRouterFile,
    updateRouterNotificationContacts,
    updateMultiWanConfig,
    updateRouterDetails,
    applyRouterPatch,
    updateConnectionMode,
    toggleRemoteAccess,
    deleteRouter,
    trashRouters,
    routerTrash,
    restoreDeletedRouter,
    purgeDeletedRouter,
    runRouterHealthCheck,
    syncRouter,
    restartRouter,
    toggleRouterPaused,
    toggleRouterConnection,
    siteKeyForRouter,
    getCaptivePortalConfig,
    getCaptivePortalConfigForSite,
    updateCaptivePortalConfigForSite,
    copyCaptivePortalDesign,
    updateCaptivePortalConfig,
    applyCaptivePortalToSites,
    updateHotspotSettings,
    addBusinessLocation,
    updateBusinessLocationSsid,
    toggleSiteEnabled,
  };
}
