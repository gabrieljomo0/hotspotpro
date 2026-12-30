"use client";

// The map of one router of any business, with the clients on each device: to look at only.

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { DeviceList } from "@/components/dashboard/networkmap/DeviceList";
import type { NetworkMapData } from "@/components/dashboard/networkmap/layout";
import { isThere, MapDetails } from "@/components/dashboard/networkmap/MapDetails";
import { FormPicker } from "@/components/dashboard/networkmap/MapForm";
import { NetworkMapView } from "@/components/dashboard/networkmap/NetworkMapView";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { openDashboard } from "../openDashboard";
import { Loading, primaryButton, useApi } from "../ui";

export function OneRouter({ tenant, ip }: { tenant: string; ip: string }) {
  const { data, error } = useApi<{ business: string; name: string; map: NetworkMapData }>(`/api/super/network?tenant=${encodeURIComponent(tenant)}&ip=${encodeURIComponent(ip)}`, 10_000);
  const [picked, setPicked] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  async function open() {
    try {
      await openDashboard(tenant, `/dashboards/configuration/network-map?router=${encodeURIComponent(ip)}`);
    } catch (e) {
      setProblem((e as Error).message);
    }
  }
  return (
    <>
      <Link href="/super-admin/routers" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-ink"><ArrowLeft size={15} /> All routers</Link>
      {!data ? <Loading error={error} /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold text-ink">{data.business}: {data.name.split(" (")[0]}</h2>
            <HealthTag level={data.map.routerOnline ? "good" : data.map.byLogins ? "off" : "problem"} label={data.map.routerOnline ? "Online" : data.map.byLogins ? "Quiet" : "Offline"} />
            <button type="button" onClick={() => void open()} className={`${primaryButton} ml-auto`} data-testid="open-business-map">Open its dashboard</button>
          </div>
          {(problem || error) && <p className="mb-3 text-sm font-semibold text-ink">{problem || error}</p>}
          <div className="mb-4 rounded-2xl border border-line bg-surface p-3 sm:p-5">
            <FormPicker className="mb-3 w-fit" />
            <NetworkMapView map={data.map} routerName={data.name.split(" (")[0]} picked={picked} onPick={(id) => setPicked((p) => (p === id ? null : id))} query="" onClose={() => setPicked(null)}
              card={picked && isThere(data.map, picked) ? <MapDetails key={picked} ip={ip} name={data.name.split(" (")[0]} map={data.map} picked={picked} onClose={() => setPicked(null)} save={() => undefined} busy={false} /> : null} />
          </div>
          <DeviceList routers={[{ ip, name: data.name, map: data.map }]} />
        </>
      )}
    </>
  );
}
