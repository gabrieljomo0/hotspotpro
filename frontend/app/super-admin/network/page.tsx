"use client";

// Every business's network: which routers, access points and links are on or off, and the map of any one of them.

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { DeviceList } from "@/components/dashboard/networkmap/DeviceList";
import type { DeviceKind, NetworkMapData } from "@/components/dashboard/networkmap/layout";
import { isThere, MapDetails } from "@/components/dashboard/networkmap/MapDetails";
import { FormPicker } from "@/components/dashboard/networkmap/MapForm";
import { NetworkMapView } from "@/components/dashboard/networkmap/NetworkMapView";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { Toggle } from "../Toggle";
import { api, inputClass, Loading, PageInfo, primaryButton, Stat, Table, Td, useApi } from "../ui";

type Row = { tenantId: string; business: string; ip: string; router: string; online: boolean; reporting: boolean; byLogins: boolean; on: number; off: { name: string; kind: DeviceKind; port: string }[]; cut: number; people: number };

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

type Alerts = { sms: boolean; email: boolean; phone: string; emailTo: string; smsReady: boolean; emailReady: boolean };

/** Texts and emails to the super admin when something goes off or comes back. */
function AlertSettings() {
  const { data, reload } = useApi<{ settings: { deviceAlerts: Alerts } }>("/api/super/settings", 0);
  const [phone, setPhone] = useState<string | null>(null);
  const [note, setNote] = useState("");
  if (!data) return null;
  const a = data.settings.deviceAlerts;
  async function save(patch: { sms?: boolean; email?: boolean; phone?: string }) {
    setNote("");
    try {
      await api("/api/super/settings", { method: "PATCH", body: JSON.stringify({ deviceAlerts: patch }) });
      await reload();
      if (patch.phone !== undefined) { setPhone(null); setNote("Saved."); }
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  const setUp = <Link href="/super-admin/message-setup" className="font-semibold text-ink underline">Not connected yet. Set it up</Link>;
  const typed = phone ?? a.phone;
  return (
    <section className="mb-4 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm" data-testid="device-alerts">
      <h2 className="flex items-center gap-1.5 font-bold text-ink">Tell me when something goes off <InfoTip>Covers every business&apos;s routers, access points, links and switches, going off and coming back. A router counts as off after 5 minutes, a device after 3. Changes are put together in one message, at most one every 10 minutes. Texts use your own SMS credit.</InfoTip></h2>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle on={a.sms} onChange={(v) => void save({ sms: v })} label="Text me" testId="alert-sms" />
        <span className="font-semibold text-ink-2">Text</span>
        {a.sms && <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save({ phone: typed }); }}>
          <input type="tel" value={typed} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" aria-label="Phone number for alerts" className={`${inputClass} w-44! py-1.5!`} />
          {typed !== a.phone && <button type="submit" className={`${primaryButton} py-1.5!`}>Save</button>}
        </form>}
        {a.sms && (!a.smsReady ? setUp : !a.phone && <span className="font-semibold text-ink">Add your number to get texts</span>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle on={a.email} onChange={(v) => void save({ email: v })} label="Email me" testId="alert-email" />
        <span className="font-semibold text-ink-2">Email</span>
        {a.email && (a.emailReady ? <span className="text-muted">{a.emailTo}</span> : setUp)}
      </div>
      {note && <span role="status" className="font-semibold text-ink-2">{note}</span>}
    </section>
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
    .filter((r) => (show === "all" || (show === "off" ? r.off.length > 0 : !r.online && !r.byLogins)) && (!q || `${r.business} ${r.router} ${r.off.map((o) => o.name).join(" ")}`.toLowerCase().includes(q)))
    .sort((a, b) => b.off.length - a.off.length || Number(a.online) - Number(b.online) || a.business.localeCompare(b.business));
  const sum = (f: (r: Row) => number) => all.reduce((n, r) => n + f(r), 0);
  return (
    <>
      <PageInfo>Every router and gateway with the access points, links and switches heard on it. Ones with something off come first. Open one to see its map and the clients on each device.</PageInfo>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="network-summary">
        <Stat label="Routers online" value={`${sum((r) => Number(r.online))} of ${all.length}`} />
        <Stat label="Devices on" value={sum((r) => r.on)} />
        <Stat label="Devices off" value={sum((r) => r.off.length + r.cut)} />
        <Stat label="Clients online" value={sum((r) => r.people)} />
      </div>
      <AlertSettings />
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
        <Table head={["Business", "Router", "State", "Devices on", "Off", "Clients", ""]} empty={rows.length ? undefined : all.length ? "Nothing matches." : "No routers yet."}>
          {rows.map((r) => (
            <tr key={`${r.tenantId}|${r.ip}`} data-testid="network-row">
              <Td className="font-semibold text-ink">{r.business}</Td>
              <Td>{r.router.split(" (")[0]}</Td>
              <Td><HealthTag level={r.online ? "good" : r.byLogins ? "off" : "problem"} label={r.online ? (r.reporting ? "Online" : "Online, no report yet") : r.byLogins ? "Quiet" : "Offline"} /></Td>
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
