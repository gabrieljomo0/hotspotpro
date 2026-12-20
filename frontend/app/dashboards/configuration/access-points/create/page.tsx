"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Wifi } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

export default function CreateAccessPointPage() {
  const navigate = useRouter();
  const { addAccessPoint, routers, cloudGateways, businessLocations, showToast } = useDashboard();

  const [name, setName] = useState("");
  const [macAddress, setMacAddress] = useState("");
  const [ipAddress, setIpAddress] = useState("");
  const [model, setModel] = useState("");
  const [siteId, setSiteId] = useState("");
  // Explicitly defaults to "no router" — connecting an access point never
  // requires one.
  const [routerIp, setRouterIp] = useState("");
  // "router" = a TP-Link / OpenWrt / other router that sits behind a cloud gateway (never a MikroTik or Ruijie).
  const [kind, setKind] = useState<"ap" | "router">("ap");
  // Opened from a cloud gateway's page (?router=<its id>&kind=router): start linked to it.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const wanted = q.get("router");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address after load
    if (wanted && [...routers, ...cloudGateways].some((r) => r.ip === wanted)) setRouterIp(wanted);
    if (q.get("kind") === "router") setKind("router");
  }, [routers, cloudGateways]);
  const isRouter = kind === "router";

  const routersForSite = siteId ? routers.filter((r) => r.siteId === siteId) : routers;
  const gatewaysForSite = siteId ? cloudGateways.filter((r) => r.siteId === siteId) : cloudGateways;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !macAddress.trim() || !ipAddress.trim()) {
      showToast("Name, MAC address and IP address are required.");
      return;
    }
    const onCloud = cloudGateways.some((r) => r.ip === routerIp);
    if (isRouter && !onCloud) {
      showToast("Pick the cloud gateway this router belongs to. A MikroTik or Ruijie is added under Routers instead.");
      return;
    }
    const ap = addAccessPoint({
      kind,
      onCloud,
      name: name.trim(),
      macAddress: macAddress.trim(),
      ipAddress: ipAddress.trim(),
      model: model.trim(),
      siteId: siteId || null,
      routerIp: routerIp || null,
    });
    const gateway = cloudGateways.find((r) => r.ip === routerIp);
    if (ap) navigate.push(gateway ? `/dashboards/configuration/cloud-gateway/${encodeURIComponent(gateway.ip)}` : "/dashboards/configuration/access-points");
  }

  return (
    <section className="mx-auto w-full max-w-2xl">
      <nav className="mb-4 flex items-center gap-1.5 text-sm text-muted">
        <Link href="/dashboards/configuration/access-points" className="hover:text-ink">
          Access Points
        </Link>
        <ChevronRight size={14} />
        <span className="font-semibold text-ink">Add</span>
      </nav>
      <h1 className="mb-1 flex items-center gap-2 text-3xl font-black text-ink md:text-4xl">
        <Wifi className="text-ink" size={28} />
        {isRouter ? "Add router to a cloud gateway" : "Add Access Point"}
      </h1>
      <p className="mb-6 text-sm text-muted">
        {isRouter
          ? "A TP-Link, OpenWrt or other router whose WiFi logs customers in through a cloud gateway. A MikroTik or Ruijie is added under Routers instead."
          : "Add an access point, point-to-point link or other device. Link it to its router so you can see when it is on or off."}
      </p>

      <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl bg-soft/60 p-6 md:p-8">
        <div className="grid gap-5 rounded-xl bg-surface p-5 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Name <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={isRouter ? "e.g. Back Office Router" : "e.g. Front Desk AP"}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              MAC Address <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={macAddress}
              onChange={(event) => setMacAddress(event.target.value)}
              placeholder="AA:BB:CC:DD:EE:FF"
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-focus"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              IP Address <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={ipAddress}
              onChange={(event) => setIpAddress(event.target.value)}
              placeholder="192.168.1.50"
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-focus"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Model</span>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder={isRouter ? "e.g. TP-Link Archer C6, GL.iNet" : "e.g. TP-Link EAP225"}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>
        </div>

        <div className="rounded-xl bg-surface p-5">
          <p className="mb-1 text-sm font-bold text-ink">{isRouter ? "Site & cloud gateway" : "Site & Router (optional)"}</p>
          <p className="mb-4 text-xs text-faint">
            Pick the router it is plugged into. That router checks it at every check-in and shows it as on or off.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Site / Business</span>
              <select
                value={siteId}
                onChange={(event) => {
                  setSiteId(event.target.value);
                  setRouterIp("");
                }}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                <option value="">No site</option>
                {businessLocations.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">Router</span>
              <select
                value={routerIp}
                onChange={(event) => setRouterIp(event.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                <option value="">No router — standalone</option>
                {!isRouter && routersForSite.length > 0 && (
                  <optgroup label="Routers">
                  {routersForSite.map((r) => (
                    <option key={r.ip} value={r.ip}>
                      {r.name.split(" (")[0]}
                    </option>
                  ))}
                  </optgroup>
                )}
                {gatewaysForSite.length > 0 && (
                  <optgroup label="Cloud gateways">
                    {gatewaysForSite.map((r) => (
                      <option key={r.ip} value={r.ip}>{r.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
              {routersForSite.length === 0 && gatewaysForSite.length === 0 && siteId && (
                <span className="mt-1 block text-xs text-faint">
                  This site has no routers yet — that&apos;s fine, it&apos;ll stay standalone.
                </span>
              )}
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary  hover:bg-primary-hover"
          >
            Add Access Point
          </button>
          <Link
            href="/dashboards/configuration/access-points"
            className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
          >
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}
