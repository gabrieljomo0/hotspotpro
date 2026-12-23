"use client";

// A Ruijie (Reyee EG) gateway's own page. It has no MikroTik check-in, WinBox or setup script, so it gets
// its own short view: Overview (who is online through it), Setup (what to type into the gateway) and
// Settings (name, site, serial number, notes; delete).

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Users, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { RUIJIE_KINDS, type RouterInfo, type RuijieKind } from "@/components/dashboard/data/dashboard-data";
import { NetworkMapPanel } from "@/components/dashboard/networkmap/NetworkMapPanel";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { RuijieSetupSteps } from "./RuijieSetupSteps";

const TABS = ["Overview", "Network Map", "Setup", "Settings"] as const;
type Tab = (typeof TABS)[number];
const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 break-all text-2xl font-black text-ink">{value}</p>
    </div>
  );
}

function SettingsTab({ router }: { router: RouterInfo }) {
  const navigate = useRouter();
  const { routers, businessLocations, updateRouterDetails, deleteRouter, showToast } = useDashboard();
  const [name, setName] = useState(router.name);
  const [siteId, setSiteId] = useState(router.siteId ?? "");
  const [serial, setSerial] = useState(router.serialNumber ?? "");
  const [kind, setKind] = useState<RuijieKind>(router.ruijieKind ?? "gateway");
  const [notes, setNotes] = useState(router.description ?? "");
  const [error, setError] = useState("");

  function save(event: FormEvent) {
    event.preventDefault();
    const sn = serial.trim().toUpperCase().replace(/\s+/g, "");
    if (!name.trim()) return setError("Enter a name.");
    if (!/^[A-Z0-9-]{6,40}$/.test(sn)) return setError("Enter the gateway's serial number.");
    if (routers.some((r) => r.ip !== router.ip && r.serialNumber === sn)) return setError("Another device has this serial number.");
    if (routers.some((r) => r.ip !== router.ip && r.name.trim().toLowerCase() === name.trim().toLowerCase())) return setError("Another router has this name.");
    setError("");
    updateRouterDetails(router.ip, { name: name.trim(), siteId: siteId || null, serialNumber: sn, ruijieKind: kind, description: notes.trim().slice(0, 500) });
    showToast("Details saved.");
  }

  function remove() {
    if (!window.confirm(`Delete "${router.name}"? Customers on it can no longer buy or log in until you add it again (with new gateway settings).`)) return;
    deleteRouter(router.ip);
    showToast(`"${router.name}" deleted.`);
    navigate.push("/dashboards/configuration/routers");
  }

  return (
    <div className="space-y-4">
      <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <p className="font-bold text-ink">Device details</p>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Kind</span>
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as RuijieKind)} data-testid="ruijie-edit-kind">
            {(Object.keys(RUIJIE_KINDS) as RuijieKind[]).map((k) => <option key={k} value={k}>{RUIJIE_KINDS[k].label}</option>)}
          </select>
        </label>
        <label className="block"><span className="mb-1 block text-sm font-semibold">Name</span><input className={field} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} data-testid="ruijie-edit-name" /></label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Site</span>
          <select className={field} value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">No site</option>
            {businessLocations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="block"><span className="mb-1 block text-sm font-semibold">Serial number (SN)</span><input className={`${field} font-mono uppercase`} value={serial} maxLength={40} onChange={(e) => setSerial(e.target.value)} /></label>
        <label className="block"><span className="mb-1 block text-sm font-semibold">Notes</span><textarea className={`${field} h-20 py-2`} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} /></label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="ruijie-edit-save">Save details</button>
      </form>
      <div className="rounded-2xl border border-red-200 bg-surface p-5">
        <p className="font-bold text-ink">Danger zone</p>
        <p className="mt-1 text-sm text-muted">Deleting removes this device from HotspotPro. Its sales and vouchers stay.</p>
        <button type="button" className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl border border-red-300 px-4 text-sm font-semibold text-red-700 hover:bg-red-50" onClick={remove}>
          <Trash2 size={15} /> Delete device…
        </button>
      </div>
    </div>
  );
}

export function RuijieRouterView({ router, initialTab }: { router: RouterInfo; initialTab?: string | null }) {
  const { users, businessLocations } = useDashboard();
  const [tab, setTab] = useState<Tab>(initialTab === "setup" ? "Setup" : initialTab === "settings" ? "Settings" : initialTab === "map" ? "Network Map" : "Overview");
  const me = useMe();
  const mapOn = canUse(me, "network-map");
  const site = router.siteId ? businessLocations.find((s) => s.id === router.siteId) : undefined;
  const online = users.filter((u) => u.routerIp === router.ip);

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-soft text-sm font-black text-ink">RJ</span>
        <div>
          <h1 className="text-3xl font-black text-ink">{router.name}</h1>
          <p className="text-sm text-muted">{RUIJIE_KINDS[router.ruijieKind ?? "gateway"].short}{site ? ` · ${site.name}` : ""}{router.serialNumber ? ` · SN ${router.serialNumber}` : ""}</p>
        </div>
      </div>

      <div className="mb-5 inline-flex rounded-xl border border-line p-1" role="tablist">
        {TABS.filter((t) => t !== "Network Map" || mapOn).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === t ? "bg-primary text-on-primary" : "text-muted"}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Overview" && (
        <div className="space-y-4" data-testid="ruijie-overview">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Users online" value={String(online.length)} />
            <Stat label="Serial number" value={router.serialNumber || "—"} />
            <Stat label="Site" value={site?.name ?? "—"} />
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5">
            <p className="mb-3 flex items-center gap-2 font-bold text-ink"><Users size={18} /> Online through this device</p>
            {online.length === 0 ? (
              <p className="text-sm text-muted">
                Nobody yet. People show here when they log in with a voucher through this device. If it isn&apos;t set up yet, open the Setup tab.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {online.map((u) => (
                  <li key={`${u.voucherUsername}-${u.macAddress ?? ""}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="flex items-center gap-2 font-semibold"><Wifi size={14} /> {u.voucherUsername}</span>
                    <span className="text-muted">{u.package} · {u.timeLeft} left · {u.dataUsed}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {router.description && <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-ink-2"><b>Notes:</b> {router.description}</p>}
        </div>
      )}
      {tab === "Network Map" && mapOn && <NetworkMapPanel ip={router.ip} name={router.name} />}
      {tab === "Setup" && router.provisioningToken && <RuijieSetupSteps token={router.provisioningToken} kind={router.ruijieKind ?? "gateway"} />}
      {tab === "Settings" && <SettingsTab router={router} />}
    </section>
  );
}
