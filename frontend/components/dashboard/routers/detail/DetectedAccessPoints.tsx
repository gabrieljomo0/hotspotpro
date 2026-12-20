"use client";

// A router's Access Points tab: every device the router hears on its own network, found at each
// check-in from the router's neighbour list (MikroTik, UniFi, Omada, Ruijie/Reyee and other devices
// that announce themselves with MNDP, LLDP or CDP), however many there are, point-to-point links
// included. Ones that stop answering stay listed as offline for a week. Equipment on the ISP port
// is not part of this network and is left out.

import { RadioTower } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";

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
  const list = neighborsOf(router);
  const online = list.filter((n) => n.online).length;
  const byMac = (router.cudyAps?.macs ?? []).map((m) => m.toUpperCase()).filter((m) => !list.some((n) => n.mac === m));
  return (
    <article data-testid="detected-aps" className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <RadioTower size={17} className="text-ink" />
        <p className="text-base font-bold text-ink">Access points on this network</p>
        <InfoTip>Found by the router itself at every check-in: access points, point-to-point links and other network devices that announce themselves (MikroTik, UniFi, Omada, Ruijie/Reyee and most managed brands). Very basic access points that never announce themselves will not show up; add those by MAC under Hotspot so they stay online.</InfoTip>
        <span className="ml-auto text-sm text-muted" data-testid="detected-aps-count">
          {online} connected{list.length > online ? ` · ${list.length - online} offline` : ""}
        </span>
      </div>

      {list.length === 0 && byMac.length === 0 ? (
        <p className="text-sm text-faint">
          {router.status === "Online" ? "No access points heard yet. They show up within a minute of being plugged in." : "The router is offline, so nothing can be heard right now."}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((n) => (
            <div key={n.mac} data-testid="detected-ap" className="rounded-xl border border-line p-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: n.online ? "#16a34a" : "#9ca3af" }} />
                <p className="min-w-0 flex-1 truncate font-semibold text-ink">{n.identity || n.board || n.platform || "Unnamed device"}</p>
                <span className="text-xs text-muted">{n.online ? "Connected" : `Last heard ${ago(n.lastSeenAt)}`}</span>
              </div>
              <p className="mt-1 truncate text-xs text-muted">{[n.platform, n.board].filter(Boolean).join(" · ") || "Model not reported"}</p>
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
