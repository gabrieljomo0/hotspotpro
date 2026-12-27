"use client";

// One Virtual Gateway: the gateway drawn with every device plugged into it (any brand, access point or
// router) and real lights, plug-in for a new device, and what to type into each brand.
// Its devices live on the gateway itself, apart from the Access Points list and from physical routers.

import { use, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Cloud, Trash2, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NetworkMapPanel } from "@/components/dashboard/networkmap/NetworkMapPanel";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { ago } from "@/components/dashboard/accesspoints/apLive";
import { normalizeMac } from "@/components/dashboard/context/useAccessPointState";
import { GatewayDiagram } from "@/components/dashboard/virtualgateway/GatewayDiagram";
import { CUDY_ANSWER, cudyRunsLogin } from "@/components/dashboard/virtualgateway/cudyModels";
import { VirtualGatewaySteps } from "@/components/dashboard/virtualgateway/VirtualGatewaySteps";
import {
  VG_BRANDS,
  VG_BRAND_ORDER,
  deviceState,
  gatewayActivity,
  gatewayDevices,
  newDeviceId,
  nowIso,
  randomSecret,
  type VgBrand,
  type VgDevice,
} from "@/components/dashboard/virtualgateway/virtualGateway";

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

export default function VirtualGatewayDetail({ params }: { params: Promise<{ gatewayIp: string }> }) {
  const { gatewayIp } = use(params);
  const ip = decodeURIComponent(gatewayIp);
  const navigate = useRouter();
  const { cloudGateways, accessPoints, businessLocations, users, updateRouterDetails, deleteRouter, deleteAccessPoint, showToast } = useDashboard();
  const gateway = cloudGateways.find((r) => r.ip === ip);
  const mapOn = canUse(useMe(), "network-map");

  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [setupId, setSetupId] = useState<string | null>(null);
  const [form, setForm] = useState({ brand: "omada" as VgBrand, kind: "ap" as "ap" | "router", name: "", mac: "", model: "" });
  const [error, setError] = useState("");
  const [radiusOn, setRadiusOn] = useState<boolean | null>(null);
  // For the AUTH light: is HotspotPro's RADIUS login server switched on?
  useEffect(() => {
    let live = true;
    fetch("/api/routers/ruijie-setup", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { radius?: { enabled?: boolean } } | null) => live && setRadiusOn(s?.radius ? !!s.radius.enabled : null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!gateway) {
    return (
      <section className="w-full">
        <p className="text-sm text-muted">This virtual gateway may have been removed.</p>
        <Link href="/dashboards/configuration/virtual-gateway" className="mt-2 inline-block text-sm font-semibold text-ink underline">Back to Virtual Gateway</Link>
      </section>
    );
  }

  const g = gateway;
  const act = gatewayActivity(g);
  const devices = gatewayDevices(g, accessPoints);
  const online = users.filter((u) => u.routerIp === g.ip && u.status === "Active").length;
  const serving = devices.filter((d) => deviceState(g, d.macAddress).state === "serving").length;
  const site = businessLocations.find((s) => s.id === g.siteId);
  const setupDevice = devices.find((d) => d.id === (setupId ?? openId)) ?? devices[0] ?? null;
  const shownBrand = setupDevice?.brand ?? null;
  const cudyFit = form.brand === "cudy" ? cudyRunsLogin(form.model) : null;
  const open = devices.find((d) => d.id === openId) ?? null;

  function removeGateway() {
    askConfirm(`Remove virtual gateway "${g.name}"? Its devices stop logging customers in through HotspotPro.`).then((ok) => {
      if (!ok) return;
      deleteRouter(g.ip);
      navigate.push("/dashboards/configuration/virtual-gateway");
    });
  }

  function plugIn(event: FormEvent) {
    event.preventDefault();
    const name = form.name.trim();
    const mac = normalizeMac(form.mac);
    if (!name) return setError("Give the device a name.");
    if (!mac) return setError("Type its MAC address, for example AC:84:C6:12:34:56. It is on the label under the device.");
    const taken =
      cloudGateways.flatMap((gw) => gw.vgDevices ?? []).find((d) => d.macAddress === mac) ?? accessPoints.find((ap) => ap.macAddress === mac);
    if (taken) return setError(`"${taken.name}" already has this MAC address.`);
    const device: VgDevice = {
      id: newDeviceId(),
      name,
      brand: form.brand,
      kind: form.kind,
      macAddress: mac,
      ...(form.model.trim() ? { model: form.model.trim() } : {}),
      addedAt: nowIso(),
    };
    updateRouterDetails(g.ip, {
      vgDevices: [...(g.vgDevices ?? []), device],
      ...((form.brand === "openwrt" || form.brand === "cudy") && !g.chilliSecret ? { chilliSecret: randomSecret() } : {}),
    });
    showToast(`"${name}" plugged in. Set it up below; its light turns green when a customer logs in through it.`);
    setForm((f) => ({ ...f, name: "", mac: "", model: "" }));
    setError("");
    setAdding(false);
    setOpenId(device.id);
    setSetupId(device.id);
  }

  function unplug(d: VgDevice & { legacy?: boolean }) {
    askConfirm(`Unplug "${d.name}" from this gateway?`).then((ok) => {
      if (!ok) return;
      if (d.legacy) deleteAccessPoint(d.id);
      else updateRouterDetails(g.ip, { vgDevices: (g.vgDevices ?? []).filter((x) => x.id !== d.id) });
      setOpenId(null);
    });
  }

  const facts: [string, string][] = [
    ["Status", act.label],
    ["Site", site ? site.name : "No site"],
    ["Devices", `${devices.length} plugged in · ${serving} serving`],
    ["Customers online", String(online)],
    ["Last login page opened", g.lastPortalAt ? ago(g.lastPortalAt) : "Not yet"],
  ];

  return (
    <section className="w-full">
      <Link href="/dashboards/configuration/virtual-gateway" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft size={14} /> Virtual Gateway
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className={`grid h-11 w-11 place-items-center rounded-xl ${act.active ? "bg-emerald-50 text-emerald-600" : "bg-soft text-muted"}`}>
          <Cloud size={20} />
        </span>
        <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl" data-testid="cg-title">{g.name}</h1>
        <button type="button" onClick={removeGateway} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-soft" data-testid="cg-remove">
          <Trash2 size={15} /> Remove
        </button>
      </div>

      <div className="mb-6 flex flex-wrap divide-x divide-line rounded-2xl border border-line bg-surface" data-testid="cg-facts">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-[150px] flex-1 px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{k}</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-ink">{v}</p>
          </div>
        ))}
      </div>

      {mapOn && (
        <div className="mb-6">
          <p className="mb-2 text-base font-bold text-ink">Network map</p>
          <NetworkMapPanel ip={g.ip} name={g.name} addHref="#devices" />
        </div>
      )}

      <article id="devices" className="mb-6 scroll-mt-20 rounded-2xl border border-line bg-surface p-5 text-ink" data-testid="cg-aps">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <p className="text-base font-bold">Plugged-in devices</p>
          <InfoTip>
            Every light is real. On the gateway: PWR is HotspotPro&apos;s server, AUTH is its login (RADIUS) server, ACT blinks when a customer used this gateway in the last 30
            minutes. On a device: blinking green means a customer logged in or used data through it in the last 15 minutes; amber means it worked before and is quiet now; grey
            means no customer has come through it yet. Devices are told apart by MAC address, so type each one&apos;s MAC exactly. A quiet device is not always off: it may
            just have no customers.
          </InfoTip>
        </div>
        <GatewayDiagram
          gateway={g}
          devices={devices}
          radiusOn={radiusOn}
          onAdd={() => {
            setAdding(true);
            setOpenId(null);
          }}
          onOpen={(id) => {
            setOpenId(id);
            setAdding(false);
            setSetupId(null);
          }}
        />

        {adding && (
          <form onSubmit={plugIn} className="mt-4 space-y-4 rounded-xl bg-soft/60 p-4" data-testid="vg-plug-form">
            <div className="flex items-center gap-2">
              <p className="font-bold">Plug in a device</p>
              <button type="button" onClick={() => setAdding(false)} className="ml-auto rounded-lg p-1 text-muted hover:bg-surface" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Brand">
              {VG_BRAND_ORDER.map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={form.brand === b}
                  title={VG_BRANDS[b].hint}
                  onClick={() => setForm((f) => ({ ...f, brand: b }))}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${form.brand === b ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-ink hover:bg-soft"}`}
                  data-testid="vg-brand"
                >
                  {VG_BRANDS[b].label}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-[auto_1fr_1fr_1fr_auto] sm:items-end">
              <div className="flex rounded-xl border border-line bg-surface p-1" role="radiogroup" aria-label="Type">
                {(["ap", "router"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={form.kind === k}
                    onClick={() => setForm((f) => ({ ...f, kind: k }))}
                    className={`h-9 rounded-lg px-3 text-sm font-semibold ${form.kind === k ? "bg-ink text-surface" : "text-ink-2"}`}
                  >
                    {k === "ap" ? "Access point" : "Router"}
                  </button>
                ))}
              </div>
              <label className="block text-sm">
                <span className="mb-1 block font-semibold text-ink-2">Name</span>
                <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Hall AP" className={field} data-testid="vg-name" />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-semibold text-ink-2">MAC address</span>
                <input value={form.mac} onChange={(e) => setForm((f) => ({ ...f, mac: e.target.value }))} placeholder="AA:BB:CC:DD:EE:FF" className={`${field} font-mono`} data-testid="vg-mac" />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-semibold text-ink-2">Model (optional)</span>
                <input value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} placeholder="e.g. EAP225" className={field} />
              </label>
              <button type="submit" className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="vg-plug-submit">
                Plug in
              </button>
            </div>
            {form.brand === "cudy" && (
              <p className={`text-sm ${cudyFit === "yes" ? "text-emerald-700" : cudyFit === "no" ? "font-semibold text-red-700" : "text-ink-2"}`} data-testid="vg-cudy-fit">{CUDY_ANSWER[cudyFit ?? "unknown"]}</p>
            )}
            {error && <p className="text-sm font-semibold text-red-700" data-testid="vg-error">{error}</p>}
          </form>
        )}

        {open && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-soft/60 px-4 py-3 text-sm" data-testid="vg-open">
            <p className="font-bold">{open.name}</p>
            <p className="text-ink-2">{VG_BRANDS[open.brand]?.label} · {open.kind === "router" ? "Router" : "Access point"}{open.model ? ` · ${open.model}` : ""}</p>
            <p className="font-mono text-xs text-ink-2">{open.macAddress}</p>
            <p className="text-muted">{deviceState(g, open.macAddress).note}</p>
            <button type="button" onClick={() => unplug(open)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 font-semibold text-ink-2 hover:bg-soft">
              <Trash2 size={14} /> Unplug
            </button>
          </div>
        )}
      </article>

      {shownBrand && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="text-base font-bold text-ink">Set up</p>
            {devices.length > 1 &&
              devices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSetupId(d.id)}
                  data-testid="vg-setup-pick"
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${setupDevice?.id === d.id ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}
                >
                  {d.name}
                </button>
              ))}
            <span className="text-sm text-muted">{VG_BRANDS[shownBrand].label}</span>
          </div>
          <VirtualGatewaySteps
            key={`${setupDevice?.id}`}
            gateway={g}
            device={setupDevice}
            brand={shownBrand}
            onLoginUrl={(url) => {
              if (url && !/^https?:\/\//.test(url)) return showToast("The login address starts with http:// or https://");
              updateRouterDetails(g.ip, { cloudLoginUrl: url || undefined });
              showToast("Login address saved.");
            }}
          />
        </>
      )}
      {!shownBrand && <p className="text-sm text-muted">Plug in your first device to see what to type into it.</p>}
    </section>
  );
}

