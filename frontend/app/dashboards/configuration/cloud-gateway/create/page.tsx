"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Cloud } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { CLOUD_BRANDS, randomSecret, type CloudBrand } from "@/components/dashboard/cloudgateway/cloudGateway";

export default function CreateCloudGatewayPage() {
  const navigate = useRouter();
  const { cloudGateways, businessLocations, addRouter, showToast } = useDashboard();
  const token = useRef(`cg${randomSecret(22)}`);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState<CloudBrand>("omada");
  // Sites load after the page opens: until one is picked, use the first site (or a new one if there are none).
  const [picked, setSiteChoice] = useState<string | null>(null);
  const siteChoice = picked ?? businessLocations[0]?.id ?? "__new__";
  const [newSiteName, setNewSiteName] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return setError("Give the cloud gateway a name, for example the place it serves.");
    if (cloudGateways.some((r) => r.name.trim().toLowerCase() === clean.toLowerCase())) return setError("You already have a cloud gateway with this name. Pick another.");
    if (siteChoice === "__new__" && !newSiteName.trim()) return setError("Enter a name for the new site.");
    const added = addRouter({
      name: clean,
      siteId: siteChoice !== "__new__" ? siteChoice : undefined,
      newSiteName: siteChoice === "__new__" ? newSiteName.trim() : undefined,
      hotspotEnabled: true,
      loginMode: "cloud",
      hasWireless: false,
      provisioningToken: token.current,
      vendor: "Cloud",
      cloudBrand: brand,
      ...(brand === "openwrt" ? { chilliSecret: randomSecret(16) } : {}),
    });
    showToast(`"${clean}" added. Now enter its settings on your access points.`);
    navigate.push(`/dashboards/configuration/cloud-gateway/${encodeURIComponent(added.ip)}`);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <nav className="mb-4 flex items-center gap-1.5 text-sm text-muted">
        <Link href="/dashboards/configuration/cloud-gateway" className="hover:text-ink">Cloud Gateway</Link>
        <ChevronRight size={14} />
        <span className="font-semibold text-ink">Add</span>
      </nav>
      <h1 className="mb-1 flex items-center gap-2 text-3xl font-black text-ink md:text-4xl">
        <Cloud className="text-ink" size={28} />
        Add Cloud Gateway
      </h1>
      <p className="mb-6 text-sm text-muted">One cloud gateway per place. Its access points show your login page and HotspotPro checks every voucher.</p>

      <form onSubmit={submit} className="space-y-5 rounded-2xl bg-soft/60 p-6 md:p-8">
        <div className="grid gap-5 rounded-xl bg-surface p-5 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Name <span className="text-red-500">*</span></span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kasoa Shop WiFi"
              data-testid="cg-name"
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Site</span>
            <select
              value={siteChoice}
              onChange={(e) => setSiteChoice(e.target.value)}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            >
              {businessLocations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="__new__">New site…</option>
            </select>
          </label>
          {siteChoice === "__new__" && (
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">New site name</span>
              <input
                value={newSiteName}
                onChange={(e) => setNewSiteName(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
            </label>
          )}
        </div>

        <div className="rounded-xl bg-surface p-5">
          <p className="mb-3 text-sm font-bold text-ink">Which access points?</p>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Access point brand">
            {(Object.keys(CLOUD_BRANDS) as CloudBrand[]).map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={brand === b}
                data-testid={`cg-brand-${b}`}
                onClick={() => setBrand(b)}
                className={`rounded-xl border-2 p-4 text-left transition ${brand === b ? "border-primary bg-tint" : "border-line bg-surface hover:bg-soft"}`}
              >
                <p className="font-bold text-ink">{CLOUD_BRANDS[b].label}</p>
                <p className="mt-1 text-xs text-muted">{CLOUD_BRANDS[b].hint}</p>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">
            Ruijie / Reyee? Use <Link href="/dashboards/configuration/routers/ruijie" className="font-semibold text-ink underline">Add Ruijie device</Link>, it has Ruijie&apos;s own steps.
            UniFi&apos;s guest portal cannot check vouchers with RADIUS from an outside page, so UniFi needs a MikroTik in front.
          </p>
        </div>

        {error && <p className="text-sm font-semibold text-red-600" data-testid="cg-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" data-testid="cg-submit" className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Add Cloud Gateway</button>
          <Link href="/dashboards/configuration/cloud-gateway" className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2">Cancel</Link>
        </div>
      </form>
    </section>
  );
}
