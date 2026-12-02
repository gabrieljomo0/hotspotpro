"use client";

// Settings → Country & region: the business's country. It sets the router clocks and open-port
// schedules (time zone), phone numbers for SMS (dialling code), and prices on the customer portal and
// this dashboard (currency). Saved on the server, so every router and every device follows it.

import { useEffect, useState } from "react";
import { Globe2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { isCurrencyCode, setCurrencySettings } from "../shared/currency";
import { REGIONS, regionOf } from "@/lib/regions";

export function RegionSettingsPanel() {
  const { showToast } = useDashboard();
  const [saved, setSaved] = useState<string>("Ghana");
  const [country, setCountry] = useState<string>("Ghana");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    void fetch("/api/state/region", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: { country?: string } } | null) => {
        if (stop || !doc?.value?.country) return;
        setSaved(doc.value.country);
        setCountry(doc.value.country);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, []);

  const place = regionOf(country);
  const dirty = country !== saved;

  async function save() {
    setBusy(true);
    const response = await fetch("/api/state/region", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: { country } }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      showToast("Could not save the country. Try again.");
      return;
    }
    setSaved(country);
    if (isCurrencyCode(place.currency)) setCurrencySettings({ code: place.currency, mode: "manual" });
    showToast(`Country set to ${country}. Routers take the new time zone on their next check-in.`);
  }

  return (
    <section data-testid="region-settings" className="mt-6 rounded-2xl border border-[#e6e6e6] bg-white p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-6">
      <h3 className="flex items-center gap-2 text-lg font-bold text-[#1a1a1a]">
        <Globe2 size={18} /> Country &amp; region
      </h3>
      <p className="mt-1 text-sm text-[#737373]">
        Where this business runs its hotspots. It sets the routers&apos; clock and schedules, the country code for SMS, and the currency customers see on the
        login page.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="block">
          <span className="text-sm font-semibold text-[#1a1a1a]">Country</span>
          <select data-testid="region-country" value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#d4d4d4] px-3 py-2.5 text-sm">
            {REGIONS.map((r) => (
              <option key={r.country} value={r.country}>
                {r.country}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button type="button" disabled={!dirty || busy} onClick={() => setCountry(saved)} className="rounded-xl border border-[#d4d4d4] px-4 py-2.5 text-sm font-semibold text-[#525252] disabled:opacity-40">
            Cancel
          </button>
          <button type="button" data-testid="region-save" disabled={!dirty || busy} onClick={save} className="rounded-xl bg-[#1a1a1a] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
        <p className="rounded-xl bg-[#f7f7f7] px-3 py-2">
          <span className="block text-xs text-[#737373]">Time zone</span>
          <b>{place.timezone}</b>
        </p>
        <p className="rounded-xl bg-[#f7f7f7] px-3 py-2">
          <span className="block text-xs text-[#737373]">Phone code</span>
          <b>+{place.dialCode}</b>
        </p>
        <p className="rounded-xl bg-[#f7f7f7] px-3 py-2">
          <span className="block text-xs text-[#737373]">Currency</span>
          <b>{place.currency}</b>
        </p>
      </div>
      <p className="mt-3 text-xs text-[#a3a3a3]">
        Online payments currently go through Hubtel (Ghana). Other countries can sell printed and agent vouchers now; mobile-money gateways for them are added
        separately.
      </p>
    </section>
  );
}
