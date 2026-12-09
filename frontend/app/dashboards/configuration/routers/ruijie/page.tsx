"use client";

// Add a Ruijie (Reyee EG) gateway. Its own "Third-party Authentication" (ReyeeOS 2.237 or later) sends
// customers to HotspotPro's WiFi portal and checks each voucher with HotspotPro RADIUS. Nothing is pushed
// onto the gateway: this page saves it, then its router page (Setup tab) lists what to type into it.

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";

function newToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm";

export default function AddRuijiePage() {
  const navigate = useRouter();
  const { routers, businessLocations, addRouter, showToast } = useDashboard();
  const [name, setName] = useState("");
  const [siteChoice, setSiteChoice] = useState<string>(businessLocations[0]?.id ?? "__new__");
  const [newSiteName, setNewSiteName] = useState("");
  const [serial, setSerial] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  function save(event: FormEvent) {
    event.preventDefault();
    const sn = serial.trim().toUpperCase().replace(/\s+/g, "");
    if (!name.trim()) return setError("Enter a name for the gateway.");
    if (siteChoice === "__new__" && !newSiteName.trim()) return setError("Enter a name for the new site.");
    if (!/^[A-Z0-9-]{6,40}$/.test(sn)) return setError("Enter the gateway's serial number (letters and numbers, from the label or Ruijie Cloud).");
    if (routers.some((r) => r.serialNumber === sn)) return setError("A gateway with this serial number is already added.");
    if (routers.some((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase())) return setError("You already have a router with this name. Pick another.");
    const added = addRouter({
      name: name.trim(),
      siteId: siteChoice !== "__new__" ? siteChoice : undefined,
      newSiteName: siteChoice === "__new__" ? newSiteName.trim() : undefined,
      hotspotEnabled: true,
      loginMode: "cloud",
      hasWireless: false,
      provisioningToken: newToken(),
      vendor: "Ruijie",
      serialNumber: sn,
      description: notes.trim().slice(0, 500) || undefined,
    });
    showToast(`Ruijie gateway "${name.trim()}" added. Now enter its settings on the gateway.`);
    navigate.push(`/dashboards/configuration/routers/${encodeURIComponent(added.ip)}?tab=setup`);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <BackLink />
      <div className="mb-1 text-xs text-faint">Routers <span className="mx-1">›</span> Add Ruijie gateway</div>
      <h1 className="mb-2 text-3xl font-black text-ink md:text-4xl">Add a Ruijie gateway</h1>
      <p className="mb-6 text-sm text-muted md:text-base">
        For Ruijie Reyee <b>EG</b> gateways. Customers see your HotspotPro WiFi login page, buy or type a voucher, and the gateway checks it with HotspotPro.
        Ruijie access points work behind the gateway; they can&apos;t do this on their own.
      </p>

      <ol className="mb-6 grid gap-3 sm:grid-cols-2">
        {[
          ["Gateway details", "Name, site and serial number of the Reyee EG gateway."],
          ["Enter the settings on the gateway", "HotspotPro then lists the login page, RADIUS and allow-list settings to type in."],
        ].map(([t, d], i) => (
          <li key={t} className="rounded-xl border border-line bg-surface p-4">
            <p className="font-bold text-ink">{i + 1}. {t}</p>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ol>

      <p className="mb-4 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="ruijie-firmware">
        <AlertTriangle size={18} className="shrink-0" />
        <span>
          <b>Update the gateway first.</b> In Ruijie Cloud (or the gateway&apos;s web page), upgrade it to the latest ReyeeOS before you start.
          Third-party login needs ReyeeOS 2.237 or later.
        </span>
      </p>

      <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Gateway name *</span>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hostel EG105G" maxLength={60} data-testid="ruijie-name" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Site</span>
          <select className={field} value={siteChoice} onChange={(e) => setSiteChoice(e.target.value)} data-testid="ruijie-site">
            {businessLocations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="__new__">+ New site</option>
          </select>
        </label>
        {siteChoice === "__new__" && (
          <input className={field} value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} placeholder="New site name" data-testid="ruijie-new-site" />
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Serial number (SN) *</span>
          <input className={`${field} font-mono uppercase`} value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="On the label under the gateway, or in Ruijie Cloud → Devices" maxLength={40} data-testid="ruijie-sn" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Notes (optional)</span>
          <textarea className={`${field} h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="e.g. In the server room, ground floor" />
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" data-testid="ruijie-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="ruijie-save">
            Add gateway
          </button>
          <button type="button" className="h-11 rounded-xl border border-line px-6 text-sm font-semibold hover:bg-soft" onClick={() => navigate.push("/dashboards/configuration/routers")}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
