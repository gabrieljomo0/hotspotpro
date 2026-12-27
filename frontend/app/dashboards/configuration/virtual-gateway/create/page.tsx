"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Cloud, Router } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { randomSecret } from "@/components/dashboard/virtualgateway/virtualGateway";

export default function CreateVirtualGatewayPage() {
  const navigate = useRouter();
  const { cloudGateways, routers, businessLocations, addRouter, showToast } = useDashboard();
  const token = useRef(`cg${randomSecret(22)}`);
  const [name, setName] = useState("");
  // Sites load after the page opens: until one is picked, use the first site (or a new one if there are none).
  const [picked, setSiteChoice] = useState<string | null>(null);
  const siteChoice = picked ?? businessLocations[0]?.id ?? "__new__";
  const [newSiteName, setNewSiteName] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return setError("Give the virtual gateway a name, for example the place it serves.");
    // The name tells the login server where a customer is, so nothing else may have it.
    if ([...cloudGateways, ...routers].some((r) => r.name.trim().toLowerCase() === clean.toLowerCase())) return setError("You already have a router or virtual gateway with this name. Pick another.");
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
      // Ready for OpenWrt devices too (CoovaChilli's shared secret).
      chilliSecret: randomSecret(16),
    });
    showToast(`"${clean}" added. Now plug in its access points and routers.`);
    navigate.push(`/dashboards/configuration/virtual-gateway/${encodeURIComponent(added.ip)}`);
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <nav className="mb-4 flex items-center gap-1.5 text-sm text-muted">
        <Link href="/dashboards/configuration/virtual-gateway" className="hover:text-ink">Virtual Gateway</Link>
        <ChevronRight size={14} />
        <span className="font-semibold text-ink">Add</span>
      </nav>
      <h1 className="mb-1 flex items-center gap-2 text-3xl font-black text-ink md:text-4xl">
        <Cloud className="text-ink" size={28} />
        Add Virtual Gateway
      </h1>
      <p className="mb-4 text-sm text-muted">Is there a MikroTik at this place?</p>
      <div className="mb-6 grid gap-3 sm:grid-cols-2" data-testid="cg-which">
        <Link href="/dashboards/configuration/access-points" className="rounded-xl border-2 border-line bg-surface p-4 hover:bg-soft" data-testid="cg-has-mikrotik">
          <p className="flex items-center gap-2 font-bold text-ink"><Router size={16} /> Yes: use Access Points</p>
          <p className="mt-1 text-sm text-muted">Any make works, even with no login page of its own. Set it to Access Point mode and plug it into the MikroTik. Customers get the login page you have now.</p>
        </Link>
        <div className="rounded-xl border-2 border-primary bg-tint p-4">
          <p className="flex items-center gap-2 font-bold text-ink"><Cloud size={16} /> No: add a virtual gateway</p>
          <p className="mt-1 text-sm text-muted">The device runs the login itself and asks HotspotPro. It must have a Captive Portal page with RADIUS. Typing its MAC address alone is not enough.</p>
        </div>
      </div>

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

        {error && <p className="text-sm font-semibold text-red-600" data-testid="cg-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" data-testid="cg-submit" className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Add Virtual Gateway</button>
          <Link href="/dashboards/configuration/virtual-gateway" className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2">Cancel</Link>
        </div>
      </form>
    </section>
  );
}
