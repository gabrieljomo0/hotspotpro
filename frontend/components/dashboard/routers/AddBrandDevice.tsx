"use client";

// Add a Ruijie, TP-Link or Cudy gateway, router or access point. Its external portal login sends customers to HotspotPro's WiFi portal and checks each
// voucher with HotspotPro RADIUS. Nothing is pushed onto the device: this page saves it, then its router
// page (Setup tab) lists what to enter (on the device, or in its controller or cloud).

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RuijieKind } from "@/components/dashboard/data/dashboard-data";
import { randomSecret } from "@/components/dashboard/virtualgateway/virtualGateway";
import { DEVICE_BRANDS, checkDeviceId, type DeviceBrand } from "./deviceBrands";
import { useRouterSetups } from "@/components/dashboard/routers/useRouterSetups";

function newToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm";

export function AddBrandDevice({ brand }: { brand: DeviceBrand }) {
  const { kinds, id, firmware } = DEVICE_BRANDS[brand];
  const serialId = id === "serial";
  const navigate = useRouter();
  const { routers, businessLocations, addRouter, showToast } = useDashboard();
  const [kind, setKind] = useState(Object.keys(kinds)[0]);
  const k = kinds[kind];
  const [name, setName] = useState("");
  const [siteChoice, setSiteChoice] = useState<string>(businessLocations[0]?.id ?? "__new__");
  const [newSiteName, setNewSiteName] = useState("");
  const [serial, setSerial] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  // Keep an unfinished add (Routers page → Pending, and the super admin's Unfinished routers page).
  // The same token becomes the device's provisioning token, so the draft disappears once it is saved.
  const { setups, saveSetup, removeSetup } = useRouterSetups();
  const token = useRef(newToken());
  const resumeDone = useRef(false);
  useEffect(() => {
    if (resumeDone.current) return;
    const wanted = new URLSearchParams(window.location.search).get("resume");
    if (!wanted) {
      resumeDone.current = true;
      return;
    }
    const draft = setups.find((s) => s.token === wanted && s.vendor === brand);
    if (!draft || draft.vendor === "MikroTik") return; // saved drafts load just after the first render
    resumeDone.current = true;
    token.current = draft.token;
    const f = draft.form;
    window.setTimeout(() => {
      setName(f.name);
      if (Object.hasOwn(kinds, f.kind)) setKind(f.kind);
      if (f.siteChoice) setSiteChoice(f.siteChoice);
      setNewSiteName(f.newSiteName);
      setSerial(f.serial);
      setNotes(f.notes);
    }, 0);
  }, [setups, brand, kinds]);
  useEffect(() => {
    if (!resumeDone.current || !(name.trim() || serial.trim())) return;
    const timer = window.setTimeout(() => {
      saveSetup({ token: token.current, vendor: brand, stage: "details", form: { name, kind, siteChoice, newSiteName, serial, notes } });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [name, kind, siteChoice, newSiteName, serial, notes, saveSetup, brand]);

  function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError("Enter a name.");
    if (siteChoice === "__new__" && !newSiteName.trim()) return setError("Enter a name for the new site.");
    const checked = checkDeviceId(brand, k, serial, routers);
    if ("error" in checked) return setError(checked.error);
    if (routers.some((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase())) return setError("You already have a router with this name. Pick another.");
    const added = addRouter({
      name: name.trim(),
      siteId: siteChoice !== "__new__" ? siteChoice : undefined,
      newSiteName: siteChoice === "__new__" ? newSiteName.trim() : undefined,
      hotspotEnabled: true,
      loginMode: "cloud",
      hasWireless: false,
      provisioningToken: token.current,
      vendor: brand,
      ...checked.fields,
      ...(brand === "Ruijie" ? { ruijieKind: kind as RuijieKind } : { deviceKind: kind }),
      // Cudy's captive portal asks for a secret of its own (UAM secret).
      ...(k.setup === "cudy" ? { chilliSecret: randomSecret(16) } : {}),
      description: notes.trim().slice(0, 500) || undefined,
    });
    removeSetup(token.current);
    showToast(`${k.short} "${name.trim()}" added. Now enter its settings ${k.where}.`);
    navigate.push(`/dashboards/configuration/routers/${encodeURIComponent(added.ip)}?tab=setup`);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-1 text-xs text-faint">Routers <span className="mx-1">›</span> Add {brand} device</div>
      <h1 className="mb-2 text-3xl font-black text-ink md:text-4xl">Add a {brand} device</h1>
      <p className="mb-4 text-sm text-muted md:text-base">
        Customers see your HotspotPro WiFi login page, buy or type a voucher, and the device checks it with HotspotPro. What are you adding?
      </p>

      <div className={`mb-4 grid gap-3 ${Object.keys(kinds).length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`} role="radiogroup" aria-label={`Kind of ${brand} device`}>
        {Object.keys(kinds).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={kind === key}
            onClick={() => setKind(key)}
            data-testid={`device-kind-${key}`}
            className={`rounded-xl border-2 p-4 text-left transition ${kind === key ? "border-primary bg-tint" : "border-line bg-surface hover:bg-soft"}`}
          >
            <p className="font-bold text-ink">{kinds[key].label}</p>
            <p className="mt-1 text-xs text-muted">{kinds[key].series}</p>
          </button>
        ))}
      </div>
      {k.note && <p className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2" data-testid="device-note">{k.note}</p>}

      <ol className="mb-6 grid gap-3 sm:grid-cols-2">
        {[
          ["Details", `Its name, site and ${serialId ? "serial number" : "MAC address"}.`],
          [`Enter the settings ${k.where}`, "HotspotPro then lists the login page, RADIUS and allow-list settings to type in."],
        ].map(([t, d], i) => (
          <li key={t} className="rounded-xl border border-line bg-surface p-4">
            <p className="font-bold text-ink">{i + 1}. {t}</p>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ol>

      <p className="mb-4 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="device-firmware">
        <AlertTriangle size={18} className="shrink-0" />
        <span><b>Update it first.</b> {firmware}</span>
      </p>

      <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Name *</span>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder={k.example} maxLength={60} data-testid="device-name" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Site</span>
          <select className={field} value={siteChoice} onChange={(e) => setSiteChoice(e.target.value)} data-testid="device-site">
            {businessLocations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="__new__">+ New site</option>
          </select>
        </label>
        {siteChoice === "__new__" && (
          <input className={field} value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} placeholder="New site name" data-testid="device-new-site" />
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">{serialId ? "Serial number (SN) *" : k.idOptional ? "MAC address (optional)" : "MAC address *"}</span>
          <input className={`${field} font-mono uppercase`} value={serial} onChange={(e) => setSerial(e.target.value)} placeholder={serialId ? "On the device label, or in Ruijie Cloud → Devices" : "e.g. AC:84:C6:12:34:56, on the label under it"} maxLength={40} data-testid="device-sn" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Notes (optional)</span>
          <textarea className={`${field} h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="e.g. In the server room, ground floor" />
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" data-testid="device-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="device-save">
            Add {k.label.toLowerCase()}
          </button>
          <button type="button" className="h-11 rounded-xl border border-line px-6 text-sm font-semibold hover:bg-soft" onClick={() => navigate.push("/dashboards/configuration/routers")}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
