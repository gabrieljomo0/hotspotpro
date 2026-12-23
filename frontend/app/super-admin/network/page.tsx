"use client";

// Every business's network: which routers, access points and links are on or off, and the map of any one of them.

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { DeviceList } from "@/components/dashboard/networkmap/DeviceList";
import type { DeviceKind, NetworkMapData } from "@/components/dashboard/networkmap/layout";
import { MapDetails } from "@/components/dashboard/networkmap/MapDetails";
import { NetworkMapView } from "@/components/dashboard/networkmap/NetworkMapView";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { api, inputClass, Loading, PageInfo, primaryButton, Stat, Table, Td, useApi } from "../ui";

type Row = { tenantId: string; business: string; ip: string; router: string; online: boolean; reporting: boolean; on: number; off: { name: string; kind: DeviceKind; port: string }[]; cut: number; people: number };

function OneRouter({ tenant, ip }: { tenant: string; ip: string }) {
  const { data, error } = useApi<{ business: string; name: string; map: NetworkMapData }>(`/api/super/network?tenant=${encodeURIComponent(tenant)}&ip=${encodeURIComponent(ip)}`, 10_000);
  const [picked, setPicked] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  async function open() {
    try {
      await api("/api/super/view", { method: "POST", body: JSON.stringify({ tenantId: tenant }) });
      purgeLocalCache(); // never mix this business's data with another's cached copy
      window.location.assign(`/dashboards/configuration/network-map?router=${encodeURIComponent(ip)}`);
    } catch (e) {
      setProblem((e as Error).message);
    }
  }
  return (
    <>
      <Link href="/super-admin/network" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-ink"><ArrowLeft size={15} /> All networks</Link>
      {!data ? <Loading error={error} /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold text-ink">{data.business}: {data.name.split(" (")[0]}</h2>
            <HealthTag level={data.map.routerOnline ? "good" : "problem"} label={data.map.routerOnline ? "Online" : "Offline"} />
            <button type="button" onClick={() => void open()} className={`${primaryButton} ml-auto`} data-testid="open-business-map">Open its dashboard</button>
          </div>
          {(problem || error) && <p className="mb-3 text-sm font-semibold text-ink">{problem || error}</p>}
          <div className="mb-4 rounded-2xl border border-line bg-surface p-3 sm:p-5">
            <NetworkMapView map={data.map} routerName={data.name.split(" (")[0]} picked={picked} onPick={(id) => setPicked((p) => (p === id ? null : id))} query="" />
          </div>
          {picked && <div className="mb-4"><MapDetails map={data.map} picked={picked} onClose={() => setPicked(null)} save={() => undefined} busy={false} /></div>}
          <DeviceList routers={[{ ip, name: data.name, map: data.map }]} />
        </>
      )}
    </>
  );
}

function AllNetworks() {
  const { data, error } = useApi<{ routers: Row[] }>("/api/super/network");
  const [query, setQuery] = useState("");
  const [show, setShow] = useState("all");
  if (!data) return <Loading error={error} />;
  const all = data.routers;
  const q = query.trim().toLowerCase();
  const rows = all
    .filter((r) => (show === "all" || (show === "off" ? r.off.length > 0 : !r.online)) && (!q || `${r.business} ${r.router} ${r.off.map((o) => o.name).join(" ")}`.toLowerCase().includes(q)))
    .sort((a, b) => b.off.length - a.off.length || Number(a.online) - Number(b.online) || a.business.localeCompare(b.business));
  const sum = (f: (r: Row) => number) => all.reduce((n, r) => n + f(r), 0);
  return (
    <>
      <PageInfo>Every MikroTik router with the access points, links and switches heard on it. Ones with something off come first. Open one to see its map and the clients on each device.</PageInfo>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="network-summary">
        <Stat label="Routers online" value={`${sum((r) => Number(r.online))} of ${all.length}`} />
        <Stat label="Devices on" value={sum((r) => r.on)} />
        <Stat label="Devices off" value={sum((r) => r.off.length + r.cut)} />
        <Stat label="Clients online" value={sum((r) => r.people)} />
      </div>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by business, router or device" className={`${inputClass} pl-9`} />
        </div>
        <select value={show} onChange={(e) => setShow(e.target.value)} aria-label="Show" className={`${inputClass} sm:w-auto!`}>
          <option value="all">All routers</option>
          <option value="off">With a device off</option>
          <option value="offline">Router offline</option>
        </select>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <Table head={["Business", "Router", "State", "Devices on", "Off", "Clients", ""]} empty={rows.length ? undefined : all.length ? "Nothing matches." : "No MikroTik routers yet."}>
          {rows.map((r) => (
            <tr key={`${r.tenantId}|${r.ip}`} data-testid="network-row">
              <Td className="font-semibold text-ink">{r.business}</Td>
              <Td>{r.router.split(" (")[0]}</Td>
              <Td><HealthTag level={r.online ? "good" : "problem"} label={r.online ? (r.reporting ? "Online" : "Online, no report yet") : "Offline"} /></Td>
              <Td className="tabular-nums">{r.on}</Td>
              <Td>{r.off.length ? <span className="font-semibold" style={{ color: "#dc2626" }}>{r.off.map((o) => `${o.name}${o.port ? ` (${o.port})` : ""}`).join(", ")}{r.cut ? ` + ${r.cut} cut off` : ""}</span> : "—"}</Td>
              <Td className="tabular-nums">{r.people}</Td>
              <Td><Link href={`/super-admin/network?tenant=${encodeURIComponent(r.tenantId)}&ip=${encodeURIComponent(r.ip)}`} className="font-semibold text-ink underline">See map</Link></Td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  );
}

function Network() {
  const params = useSearchParams();
  const tenant = params.get("tenant");
  const ip = params.get("ip");
  return tenant && ip ? <OneRouter key={`${tenant}|${ip}`} tenant={tenant} ip={ip} /> : <AllNetworks />;
}
export default function SuperNetworkPage() {
  return <Suspense><Network /></Suspense>;
}
