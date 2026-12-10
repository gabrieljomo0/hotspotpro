"use client";

// Add a Ruijie device: a Reyee EG gateway, a Reyee router, or an access point managed in Ruijie Cloud.
// Its "third-party / external portal" login sends customers to HotspotPro's WiFi portal and checks each
// voucher with HotspotPro RADIUS. Nothing is pushed onto the device: this page saves it, then its router
// page (Setup tab) lists what to enter (on the device for a gateway/router, in Ruijie Cloud for an AP).

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { RUIJIE_KINDS, type RuijieKind } from "@/components/dashboard/data/dashboard-data";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { useRouterSetups } from "@/components/dashboard/routers/useRouterSetups";

function newToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm";

export default function AddRuijiePage() {
  const navigate = useRouter();
  const { routers, businessLocations, addRouter, showToast } = useDashboard();
  const [kind, setKind] = useState<RuijieKind>("gateway");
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
    const draft = setups.find((s) => s.token === wanted && s.vendor === "Ruijie");
    if (!draft || draft.vendor !== "Ruijie") return; // saved drafts load just after the first render
    resumeDone.current = true;
    token.current = draft.token;
    const f = draft.form;
    window.setTimeout(() => {
      setName(f.name);
      if (f.kind in RUIJIE_KINDS) setKind(f.kind as RuijieKind);
      if (f.siteChoice) setSiteChoice(f.siteChoice);
      setNewSiteName(f.newSiteName);
      setSerial(f.serial);
      setNotes(f.notes);
    }, 0);
  }, [setups]);
  useEffect(() => {
    if (!resumeDone.current || !(name.trim() || serial.trim())) return;
    const timer = window.setTimeout(() => {
      saveSetup({ token: token.current, vendor: "Ruijie", stage: "details", form: { name, kind, siteChoice, newSiteName, serial, notes } });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [name, kind, siteChoice, newSiteName, serial, notes, saveSetup]);

  function save(event: FormEvent) {
    event.preventDefault();
    const sn = serial.trim().toUpperCase().replace(/\s+/g, "");
    const word = RUIJIE_KINDS[kind].label.toLowerCase();
    if (!name.trim()) return setError(`Enter a name for the ${word}.`);
    if (siteChoice === "__new__" && !newSiteName.trim()) return setError("Enter a name for the new site.");
    if (!/^[A-Z0-9-]{6,40}$/.test(sn)) return setError(`Enter the ${word}'s serial number (letters and numbers, from the label or Ruijie Cloud).`);
    if (routers.some((r) => r.serialNumber === sn)) return setError("A device with this serial number is already added.");
    if (routers.some((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase())) return setError("You already have a router with this name. Pick another.");
    const added = addRouter({
      name: name.trim(),
      siteId: siteChoice !== "__new__" ? siteChoice : undefined,
      newSiteName: siteChoice === "__new__" ? newSiteName.trim() : undefined,
      hotspotEnabled: true,
      loginMode: "cloud",
      hasWireless: false,
      provisioningToken: token.current,
      vendor: "Ruijie",
      serialNumber: sn,
      ruijieKind: kind,
      description: notes.trim().slice(0, 500) || undefined,
    });
    removeSetup(token.current);
    showToast(`${RUIJIE_KINDS[kind].short} "${name.trim()}" added. Now enter its settings${kind === "ap" ? " in Ruijie Cloud" : ""}.`);
    navigate.push(`/dashboards/configuration/routers/${encodeURIComponent(added.ip)}?tab=setup`);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <BackLink />
      <div className="mb-1 text-xs text-faint">Routers <span className="mx-1">›</span> Add Ruijie device</div>
      <h1 className="mb-2 text-3xl font-black text-ink md:text-4xl">Add a Ruijie device</h1>
      <p className="mb-4 text-sm text-muted md:text-base">
        Customers see your HotspotPro WiFi login page, buy or type a voucher, and the device checks it with HotspotPro. What are you adding?
      </p>

      <div className="mb-6 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Kind of Ruijie device">
        {(Object.keys(RUIJIE_KINDS) as RuijieKind[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            data-testid={`ruijie-kind-${k}`}
            className={`rounded-xl border-2 p-4 text-left transition ${kind === k ? "border-primary bg-tint" : "border-line bg-surface hover:bg-soft"}`}
          >
            <p className="font-bold text-ink">{RUIJIE_KINDS[k].label}</p>
            <p className="mt-1 text-xs text-muted">{RUIJIE_KINDS[k].series}</p>
          </button>
        ))}
      </div>
      {kind === "ap" && (
        <p className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2" data-testid="ruijie-ap-note">
          For an access point on its own (no Ruijie gateway). It must be added to a project in <b>Ruijie Cloud</b>: the login settings are entered there, not on the access point.
          If your access points sit behind a Ruijie gateway, add the <b>gateway</b> instead.
        </p>
      )}

      <ol className="mb-6 grid gap-3 sm:grid-cols-2">
        {[
          [`${RUIJIE_KINDS[kind].label} details`, `Name, site and serial number of the ${RUIJIE_KINDS[kind].label.toLowerCase()}.`],
          [kind === "ap" ? "Enter the settings in Ruijie Cloud" : `Enter the settings on the ${RUIJIE_KINDS[kind].label.toLowerCase()}`, "HotspotPro then lists the login page, RADIUS and allow-list settings to type in."],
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
          <b>Update the {RUIJIE_KINDS[kind].label.toLowerCase()} first.</b> In Ruijie Cloud{kind === "ap" ? "" : " (or its web page)"}, upgrade it to the latest ReyeeOS before you start.
          {kind === "gateway" ? " Third-party login needs ReyeeOS 2.237 or later." : " Older firmware may not offer a third-party (external) login page."}
        </span>
      </p>

      <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">{RUIJIE_KINDS[kind].label} name *</span>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "ap" ? "e.g. Hostel lobby AP" : kind === "router" ? "e.g. Shop Reyee router" : "e.g. Hostel EG105G"} maxLength={60} data-testid="ruijie-name" />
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
          <input className={`${field} font-mono uppercase`} value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="On the device label, or in Ruijie Cloud → Devices" maxLength={40} data-testid="ruijie-sn" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink">Notes (optional)</span>
          <textarea className={`${field} h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="e.g. In the server room, ground floor" />
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" data-testid="ruijie-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="ruijie-save">
            Add {RUIJIE_KINDS[kind].label.toLowerCase()}
          </button>
          <button type="button" className="h-11 rounded-xl border border-line px-6 text-sm font-semibold hover:bg-soft" onClick={() => navigate.push("/dashboards/configuration/routers")}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
