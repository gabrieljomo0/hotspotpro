"use client";

// A router's Access Points tab: every device the router hears on its own network, found at each
// check-in from the router's neighbour list (MikroTik, UniFi, Omada, Ruijie/Reyee and other devices
// that announce themselves with MNDP, LLDP or CDP), however many there are, point-to-point links
// included. Ones that stop answering stay listed as offline for a week. Equipment on the ISP port
// is not part of this network and is left out.

import { RadioTower } from "lucide-react";

import Link from "next/link";

import { FoundDevices, useFoundDevices } from "@/components/dashboard/networkmap/FoundDevices";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { apLive } from "@/components/dashboard/accesspoints/apLive";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { DevicePicture } from "@/components/dashboard/routers/RouterPicture";
import { apHealth, apModel, neighborHealth } from "@/components/dashboard/routers/deviceHealth";

export type RouterNeighbor = {
  mac: string; address: string; identity: string; board: string; platform: string; iface: string;
  firstSeenAt: string; lastSeenAt: string; online: boolean;
};

export const neighborsOf = (router: { neighbors?: unknown }): RouterNeighbor[] =>
  Array.isArray(router.neighbors) ? (router.neighbors as RouterNeighbor[]).filter((n) => n && typeof n.mac === "string") : [];

function ago(iso: string) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const m = Math.round(ms / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export function DetectedAccessPoints({ router }: { router: RouterInfo }) {
  const { accessPoints, routers, cloudGateways } = useDashboard();
  const me = useMe();
  const quiet = useFoundDevices(router.ip, true);
  // Access points can belong to a router or a virtual gateway.
  const devices = [...routers, ...cloudGateways];
  // While the router is offline nothing is being checked: show the last state as unknown, not "Connected".
  const live = router.status === "Online";
  const added = accessPoints.filter((ap) => ap.routerIp === router.ip);
  const addedMacs = new Set(added.map((ap) => ap.macAddress.toUpperCase()));
  const addedIps = new Set(added.map((ap) => ap.ipAddress.trim()).filter(Boolean));
  // Devices you added are listed once, in "Added by you", even when the router also hears them.
  const list = neighborsOf(router)
    .filter((n) => !addedMacs.has(n.mac) && !(n.address && addedIps.has(n.address)))
    .map((n) => (live ? n : { ...n, online: false }));
  const addedLive = added.map((ap) => ({ ap, st: apLive(ap, devices) }));
  const online = list.filter((n) => n.online).length + addedLive.filter((x) => x.st.state === "on").length + quiet.filter((x) => x.device.state === "on").length;
  const offline = list.length - list.filter((n) => n.online).length + addedLive.filter((x) => x.st.state === "off").length + quiet.filter((x) => x.device.state === "off" || x.device.state === "cut").length;
  const byMac = (router.cudyAps?.macs ?? []).map((m) => m.toUpperCase()).filter((m) => !list.some((n) => n.mac === m) && !quiet.some((x) => x.device.mac === m));
  return (
    <article data-testid="detected-aps" className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <RadioTower size={17} className="text-ink" />
        <p className="text-base font-bold text-ink">Access points on this network</p>
        <InfoTip>Found by the router itself at every check-in: access points, point-to-point links and other network devices that announce themselves (MikroTik, UniFi, Omada, Ruijie/Reyee and most managed brands). Very basic access points that never announce themselves will not show up; add those by MAC under Hotspot so they stay online.</InfoTip>
        {canUse(me, "network-map") && (
          <Link href={`/dashboards/configuration/network-map?router=${encodeURIComponent(router.ip)}`} data-testid="open-network-map" className="ml-auto text-sm font-semibold text-ink underline">Network map</Link>
        )}
        <span className={`${canUse(me, "network-map") ? "" : "ml-auto "}text-sm text-muted`} data-testid="detected-aps-count">
          {live ? `${online} on${offline ? ` · ${offline} off` : ""}` : "Router offline: not being checked"}
        </span>
      </div>

      {addedLive.length > 0 && (
        <div className="mb-4" data-testid="added-aps">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Added by you</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {addedLive.map(({ ap, st }) => (
              <Link key={ap.id} href={`/dashboards/configuration/access-points/${ap.id}/edit`} data-testid="added-ap" className="rounded-xl border border-line p-3 hover:bg-soft">
                <div className="flex items-center gap-3">
                  <DevicePicture mac={ap.macAddress} model={apModel(ap, devices)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{ap.name}</p>
                    <p className="truncate text-xs text-muted">{apModel(ap, devices) || "Model not reported yet"}</p>
                  </div>
                  {(() => {
                    const h = apHealth(ap, devices, st);
                    return <HealthTag level={h.level} label={h.label} reasons={h.reasons} testId="ap-health" />;
                  })()}
                </div>
                <p className="mt-1 truncate font-mono text-xs text-ink-2">{[ap.ipAddress, ap.macAddress].filter(Boolean).join(" · ")}</p>
                <p className="mt-0.5 truncate text-xs text-faint">{st.state === "on" ? "Answering now" : st.note}</p>
              </Link>
            ))}
          </div>
        </div>
      )}

      <FoundDevices found={quiet} title="Recognised by their maker" />

      {list.length === 0 && byMac.length === 0 ? (
        addedLive.length > 0 || quiet.length > 0 ? null : (
        <p className="text-sm text-faint">
          {router.status === "Online" ? "No access points heard yet. They show up within a minute of being plugged in." : "The router is offline, so nothing can be heard right now."}
        </p>
        )
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((n) => (
            <div key={n.mac} data-testid="detected-ap" className="rounded-xl border border-line p-3">
              <div className="flex items-center gap-3">
                <DevicePicture mac={n.mac} model={n.board || n.platform} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{n.identity || n.board || n.platform || "Unnamed device"}</p>
                  <p className="truncate text-xs text-muted">{[n.platform, n.board].filter(Boolean).join(" · ") || "Model not reported"}</p>
                </div>
                {(() => {
                  const h = neighborHealth(n, live);
                  return <HealthTag level={h.level} label={n.online || !live ? h.label : `Off · ${ago(n.lastSeenAt)}`} reasons={h.reasons} testId="ap-health" />;
                })()}
              </div>
              <p className="mt-1 truncate font-mono text-xs text-ink-2">
                {n.address ? `${n.address} · ` : ""}{n.mac}
              </p>
              {n.iface && <p className="mt-0.5 truncate text-xs text-faint">On port {n.iface.replace(/[,;]/g, " / ")}</p>}
            </div>
          ))}
          {byMac.map((mac) => (
            <div key={mac} className="rounded-xl border border-dashed border-line p-3">
              <p className="font-semibold text-ink">Added by MAC</p>
              <p className="mt-1 font-mono text-xs text-ink-2">{mac}</p>
              <p className="mt-0.5 text-xs text-faint">Kept online without a login; it does not announce itself.</p>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
