"use client";

// Equipment the routers found by themselves, that nobody typed in: on Access Points (every router), and on a router's own
// Access Points tab (only the ones that do not announce themselves; the rest are already listed there).

import { useEffect, useState } from "react";
import Link from "next/link";
import { DevicePicture } from "@/components/dashboard/routers/RouterPicture";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { KIND_LABEL, type MapDevice } from "./layout";
import { STATE_LABEL, stateLevel } from "./NetworkMapView";

type Found = { ip: string; router: string; device: MapDevice };

export function useFoundDevices(ip?: string, quietOnly = false): Found[] {
  const me = useMe();
  const on = canUse(me, "network-map") && canUse(me, "found-aps");
  const [found, setFound] = useState<Found[]>([]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/routers/map${ip ? `?ip=${encodeURIComponent(ip)}` : ""}`, { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) return;
        const json = (await response.json()) as { routers?: { ip: string; name: string; map: { devices: MapDevice[] } }[]; devices?: MapDevice[] };
        const routers = ip ? [{ ip, name: "", map: { devices: json.devices ?? [] } }] : (json.routers ?? []);
        if (live) setFound(routers.flatMap((r) => r.map.devices.filter((d) => !d.addedId && (!quietOnly || d.found)).map((device) => ({ ip: r.ip, router: r.name.split(" (")[0], device }))));
      } catch {
        /* the next round tries again */
      }
    };
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    return () => { live = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [on, ip, quietOnly]);
  return found;
}

export function FoundDevices({ found, title = "Found by itself" }: { found: Found[]; title?: string }) {
  if (!found.length) return null;
  return (
    <section className="mb-5" data-testid="found-devices">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
        {title} ({found.length})
        <InfoTip label="How they are found">
          A device plugged into a MikroTik shows here and on that router&apos;s map within about a minute. It is recognised by what it announces, or by
          its maker. Open it to give it a name or say it is not yours. On other gateways an access point shows after a customer signs in through it.
        </InfoTip>
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {found.map(({ ip, router, device: d }) => (
          <Link key={`${ip}|${d.mac}`} href={`/dashboards/configuration/routers/${encodeURIComponent(ip)}?tab=map&device=${encodeURIComponent(d.mac)}`} data-testid="found-device" className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-3 hover:bg-soft/50">
            <DevicePicture mac={d.mac} model={d.model || d.brand} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{d.name}</span>
              <span className="block truncate text-xs text-muted">{[KIND_LABEL[d.kind], router, d.port].filter(Boolean).join(" · ")}</span>
              <span className="block truncate font-mono text-xs text-faint">{[d.ip, d.mac].filter(Boolean).join(" · ")}</span>
            </span>
            <HealthTag level={stateLevel(d.state)} label={STATE_LABEL[d.state]} reasons={d.note ? [d.note] : undefined} testId="found-state" />
          </Link>
        ))}
      </div>
    </section>
  );
}
