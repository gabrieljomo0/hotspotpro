"use client";

// Settings → Country & region: the business's country, region and city. It sets the router clocks and open-port
// schedules (time zone), phone numbers for SMS (dialling code), and prices on the customer portal and
// this dashboard (currency). Saved on the server, so every router and every device follows it.

import { useEffect, useState } from "react";
import { Globe2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import { isCurrencyCode, setCurrencySettings } from "../shared/currency";
import { REGIONS, regionOf } from "@/lib/regions";

export function RegionSettingsPanel() {
  const { showToast } = useDashboard();
  type Place = { country: string; area: string; city: string };
  const [saved, setSaved] = useState<Place>({ country: "Ghana", area: "", city: "" });
  const [form, setForm] = useState<Place>(saved);
  const country = form.country;
  const setCountry = (c: string) => setForm((f) => ({ ...f, country: c }));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    void fetch("/api/state/region", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: { country?: string; area?: string; city?: string } } | null) => {
        if (stop || !doc?.value?.country) return;
        const next = { country: doc.value.country, area: doc.value.area ?? "", city: doc.value.city ?? "" };
        setSaved(next);
        setForm(next);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const place = regionOf(country);
  const dirty = form.country !== saved.country || form.area.trim() !== saved.area || form.city.trim() !== saved.city;

  async function save() {
    setBusy(true);
    const response = await fetch("/api/state/region", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: { country, area: form.area.trim(), city: form.city.trim() } }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      showToast("Could not save the country. Try again.");
      return;
    }
    setSaved({ country, area: form.area.trim(), city: form.city.trim() });
    if (isCurrencyCode(place.currency)) setCurrencySettings({ code: place.currency, mode: "manual" });
    showToast(country !== saved.country ? `Country set to ${country}. Routers take the new time zone on their next check-in.` : "Saved.");
  }

  return (
    <section data-testid="region-settings" className="mt-6 rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-6">
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <Globe2 size={18} /> Country &amp; region
        <InfoTip label="About country and region">
          Where this business runs its hotspots. The country sets the routers&apos; clock and schedules, the phone code for SMS, and the currency customers see on the
          login page. Online payments currently go through Hubtel (Ghana).
        </InfoTip>
      </h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="text-sm font-semibold text-ink">Country</span>
          <select data-testid="region-country" value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm">
            {REGIONS.map((r) => (
              <option key={r.country} value={r.country}>
                {r.country}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-ink">Region</span>
          <input
            data-testid="region-area"
            value={form.area}
            maxLength={60}
            onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
            placeholder={country === "Ghana" ? "e.g. Greater Accra" : "Region or state"}
            className="mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-ink">City / town</span>
          <input
            data-testid="region-city"
            value={form.city}
            maxLength={60}
            onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
            placeholder={country === "Ghana" ? "e.g. Accra" : "City or town"}
            className="mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm"
          />
        </label>
      </div>
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
        <p className="rounded-xl bg-soft-2 px-3 py-2">
          <span className="block text-xs text-muted">Time zone</span>
          <b>{place.timezone}</b>
        </p>
        <p className="rounded-xl bg-soft-2 px-3 py-2">
          <span className="block text-xs text-muted">Phone code</span>
          <b>+{place.dialCode}</b>
        </p>
        <p className="rounded-xl bg-soft-2 px-3 py-2">
          <span className="block text-xs text-muted">Currency</span>
          <b>{place.currency}</b>
        </p>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" disabled={!dirty || busy} onClick={() => setForm(saved)} className="rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" data-testid="region-save" disabled={!dirty || busy} onClick={save} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </section>
  );
}
