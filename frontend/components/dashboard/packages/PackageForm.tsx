"use client";

// The full package creation/editing form — used both by "Create Package"
// and by "Edit" on an existing package (the same form, just pre-filled).
// It's split into 5 sections: Basic Config, Speed & Performance, Pricing &
// Devices, Advanced Features (PackageCapabilities) and Availability &
// Visibility (PackageStorefront, with a live preview).
// The parent page passes in an initial value and an onSubmit callback —
// this component doesn't talk to the shared dashboard state directly.

import { defaultPruneDays } from "./prune";
import { localizeAmountString, sym } from "@/components/dashboard/shared/currency";
import { useEffect, useState, type FormEvent } from "react";
import { Building2, Settings2, Gauge, Wallet } from "lucide-react";

import type {
  PackageInput,
  PackageDurationUnit,
  BusinessLocation,
  AgentProfile,
} from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { PackageCapabilities } from "./PackageCapabilities";
import { speedLabel } from "./speedInput";
import { VoucherAllowanceFields } from "../vouchers/VoucherAllowanceFields";
import { PackageStorefront } from "./PackageStorefront";

const DURATION_UNITS: PackageDurationUnit[] = [
  "Minutes",
  "Hours",
  "Days",
  "Weeks",
  "Months",
];

export const DEFAULT_FORM: PackageInput = {
  name: "",
  description: "",
  durationValue: 1,
  durationUnit: "Days",
  uploadMbps: 5,
  downloadMbps: 10,
  fupValue: null,
  fupUnit: "GB",
  throttleEnabled: false,
  throttleAtValue: null,
  throttleAtUnit: "GB",
  throttleSpeedMbps: 1,
  price: "",
  devices: 1,
  deviceMode: "first",
  limitBy: "both",
  countFrom: "signin",
  freeTrial: false,
  burstEnabled: false,
  scheduleEnabled: false,
  pppoeEnabled: false,
  hotspotEnabled: true,
  agentResellingEnabled: false,
  agentPrice: "",
  status: "Active",
  featured: false,
  displayOrder: 0,
  routerIps: [],
  applySiteId: null,
  applyToAllSites: false,
  applyToAllAgents: false,
};

const TOGGLE_COLORS: Record<string, { on: string }> = {
  emerald: { on: "bg-emerald-500" },
  orange: { on: "bg-amber-500" },
  blue: { on: "bg-blue-500" },
  teal: { on: "bg-blue-500" },
  cyan: { on: "bg-blue-500" },
  violet: { on: "bg-blue-500" },
  amber: { on: "bg-amber-500" },
  pink: { on: "bg-blue-500" },
};

function Switch({
  checked,
  onChange,
  color = "emerald",
}: {
  checked: boolean;
  onChange: () => void;
  color?: keyof typeof TOGGLE_COLORS;
}) {
  const onColor = TOGGLE_COLORS[color].on;
  return (
    <button
      type="button"
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${
        checked ? onColor : "bg-[#e6e6e6]"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  subtitle,
  color,
}: {
  icon: typeof Building2;
  title: string;
  subtitle: string;
  color: string;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${color}`}>
        <Icon size={18} />
      </span>
      <div>
        <h3 className="text-base font-bold text-[#1a1a1a]">{title}</h3>
        <p className="text-xs text-[#737373]">{subtitle}</p>
      </div>
    </div>
  );
}

export function PackageForm({
  initialValues,
  submitLabel,
  onSubmit,
  onSubmitAndCreateAnother,
  routers,
  businessLocations,
  actingAgent,
}: {
  initialValues?: Partial<PackageInput>;
  submitLabel: string;
  onSubmit: (input: PackageInput) => void;
  onSubmitAndCreateAnother?: (input: PackageInput) => void;
  routers: RouterInfo[];
  businessLocations: BusinessLocation[];
  // Passed only from the agent portal, so "Agent price" can be capped
  // against their resale markup limit. Omitted on the admin side, where
  // no cap applies.
  actingAgent?: AgentProfile;
}) {
  // An agent never picks a router or site: they sell on the router the admin
  // put them on, so their packages are tied to that router automatically.
  const agentRouterIp = actingAgent?.routerIp ?? null;
  const agentSiteId = agentRouterIp ? routers.find((r) => r.ip === agentRouterIp)?.siteId ?? null : null;

  const [form, setForm] = useState<PackageInput>(() => {
    const initialSiteId = initialValues?.applySiteId ?? businessLocations[0]?.id ?? "";
    const siteRouters = routers.filter((r) => r.siteId === initialSiteId).map((r) => r.ip);
    return {
      ...DEFAULT_FORM,
      routerIps: initialValues?.routerIps ?? (siteRouters.length > 0 ? siteRouters : routers[0] ? [routers[0].ip] : []),
      ...initialValues,
      ...(actingAgent ? { routerIps: agentRouterIp ? [agentRouterIp] : [] } : {}),
      // Saved prices carry the symbol they were saved with — show them in
      // the currency that is active now.
      ...(initialValues?.price ? { price: localizeAmountString(initialValues.price) } : {}),
    };
  });
  // Download is typed (empty = no limit); upload is picked from a list (default 5 Mbps).
  const [downloadText, setDownloadText] = useState(() => (form.downloadMbps > 0 ? String(form.downloadMbps) : ""));
  const speedError = downloadText.trim() !== "" && !(Number(downloadText) > 0) ? "Enter the download speed as a number of Mbps, e.g. 10. Leave it empty for no limit." : "";
  // Keep the box in step when the form is reset (e.g. "create another").
  useEffect(() => {
    if (Number(downloadText || 0) !== form.downloadMbps) setDownloadText(form.downloadMbps > 0 ? String(form.downloadMbps) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.downloadMbps]);
  const deviceMode = form.devices > 1 ? "together" : form.deviceMode === "switch" ? "switch" : "first";
  const [devicesText, setDevicesText] = useState(() => String(form.devices ?? 1));
  // Keep the box in step when the form is reset (e.g. "create another").
  useEffect(() => {
    if (devicesText !== "" && Number(devicesText) !== form.devices) setDevicesText(String(form.devices));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.devices]);
  const [selectedSiteId, setSelectedSiteId] = useState(
    initialValues?.applySiteId ?? businessLocations[0]?.id ?? "",
  );
  // "router": hand-pick from one site. "all": every router, every site —
  // lets one package be sold anywhere, including sites created later.
  const [applyScope, setApplyScope] = useState<"router" | "all">(
    initialValues?.applyToAllSites ? "all" : "router",
  );

  const siteRouters = routers.filter((r) => r.siteId === selectedSiteId);
  const siteRouterIps = siteRouters.map((r) => r.ip);
  const allRouterIps = routers.map((r) => r.ip);

  function update<K extends keyof PackageInput>(key: K, value: PackageInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function toggleRouter(ip: string) {
    setForm((current) => ({
      ...current,
      routerIps: current.routerIps.includes(ip)
        ? current.routerIps.filter((r) => r !== ip)
        : [...current.routerIps, ip],
    }));
  }

  function handleSiteChange(siteId: string) {
    setSelectedSiteId(siteId);
    // Selecting a different site starts you off with every router under
    // it checked — the friendly default — and you can then deselect any
    // you don't want.
    const newSiteRouterIps = routers.filter((r) => r.siteId === siteId).map((r) => r.ip);
    update("routerIps", newSiteRouterIps);
  }

  function handleScopeChange(scope: "router" | "all") {
    setApplyScope(scope);
    if (scope === "all") {
      update("routerIps", allRouterIps);
    } else {
      update("routerIps", siteRouterIps.length > 0 ? siteRouterIps : routers[0] ? [routers[0].ip] : []);
    }
  }

  function resolveScopedInput(): PackageInput {
    if (actingAgent) {
      return {
        ...form,
        routerIps: agentRouterIp ? [agentRouterIp] : [],
        applySiteId: agentSiteId,
        applyToAllSites: false,
      };
    }
    if (applyScope === "all") {
      return { ...form, routerIps: allRouterIps, applySiteId: null, applyToAllSites: true };
    }
    return {
      ...form,
      applySiteId: businessLocations.length > 0 ? selectedSiteId || null : null,
      applyToAllSites: false,
    };
  }

  // Mirrors the same check shown live in PackageCapabilities -- kept
  // here too so a capped agent literally cannot submit an over-the-cap
  // price, not just see a warning about it.
  function isAgentPriceOverCap(input: PackageInput): boolean {
    if (!actingAgent || actingAgent.maxResaleMarkupPercent === null) return false;
    if (input.agentPrice.trim() === "") return false;
    const basePrice = Number(input.price.replace(/[^0-9.]/g, "")) || 0;
    const capAmount = basePrice * (1 + actingAgent.maxResaleMarkupPercent / 100);
    const entered = Number(input.agentPrice);
    return !Number.isNaN(entered) && entered > capAmount;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0) return;
    if (isAgentPriceOverCap(finalInput) || speedError) return;
    onSubmit(finalInput);
  }

  function handleSubmitAndCreateAnother(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0) return;
    if (isAgentPriceOverCap(finalInput) || speedError) return;
    onSubmitAndCreateAnother?.(finalInput);
    const resetSiteId = businessLocations[0]?.id ?? "";
    const resetRouterIps = actingAgent
      ? agentRouterIp
        ? [agentRouterIp]
        : []
      : routers.filter((r) => r.siteId === resetSiteId).map((r) => r.ip);
    setForm({
      ...DEFAULT_FORM,
      routerIps: resetRouterIps.length > 0 ? resetRouterIps : !actingAgent && routers[0] ? [routers[0].ip] : [],
    });
    setSelectedSiteId(resetSiteId);
    setApplyScope("router");
  }

  const hasValidTargets = form.routerIps.length > 0;
  const priceOverCap = isAgentPriceOverCap(form);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Basic Configuration */}
      <section className="rounded-2xl border-2 border-blue-100 bg-blue-50 p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        <SectionHeader
          icon={Settings2}
          title="Basic Configuration"
          subtitle="Define the package basic settings."
          color="bg-blue-500"
        />

        <div className="space-y-5">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">
              Name of package <span className="text-red-500">*</span>
            </span>
            <input
              required
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="Eg. Basic, Standard, Premium or Platinum"
              className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
            />
          </label>

          {actingAgent ? (
            <div
              data-testid="agent-router-note"
              className={`rounded-xl border p-3 text-xs ${
                agentRouterIp ? "border-blue-100 bg-blue-50 text-[#525252]" : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {agentRouterIp
                ? "This package is automatically set up on the router your admin assigned to you — you don't need to choose a router or site."
                : "Your admin hasn't assigned you a router yet, so you can't create a package. Ask them to assign one."}
            </div>
          ) : (
            <>
          <div className="rounded-2xl border-2 border-blue-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500 text-white">
                <Building2 size={16} />
              </span>
              <span className="text-sm font-bold text-[#1a1a1a]">
                Site / Business &amp; Routers <span className="text-red-500">*</span>
              </span>
            </div>

            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleScopeChange("router")}
                className={`rounded-xl border-2 p-3 text-left transition ${
                  applyScope === "router" ? "border-blue-400 bg-white" : "border-blue-100 bg-white hover:bg-white"
                }`}
              >
                <p className="text-sm font-bold text-[#1a1a1a]">Specific site / routers</p>
                <p className="text-xs text-[#737373]">Pick one site, then its routers.</p>
              </button>
              <button
                type="button"
                onClick={() => handleScopeChange("all")}
                className={`rounded-xl border-2 p-3 text-left transition ${
                  applyScope === "all" ? "border-blue-400 bg-white" : "border-blue-100 bg-white hover:bg-white"
                }`}
              >
                <p className="text-sm font-bold text-[#1a1a1a]">Universal (any router)</p>
                <p className="text-xs text-[#737373]">
                  No router to choose now. Pick the router when you create vouchers. Also covers routers added later.
                </p>
              </button>
            </div>

            <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-xl border-2 border-blue-100 bg-white p-3 hover:bg-white">
              <input
                type="checkbox"
                data-testid="apply-all-agents"
                checked={Boolean(form.applyToAllAgents)}
                onChange={(event) => update("applyToAllAgents", event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-blue-500"
              />
              <span>
                <span className="block text-sm font-bold text-[#1a1a1a]">All agents</span>
                <span className="block text-xs text-[#737373]">
                  Every agent can sell this package whichever router they&apos;re on — including agents you add later.
                </span>
              </span>
            </label>

            {applyScope === "all" ? (
              <div className="rounded-xl border border-blue-200 bg-white p-3 text-xs text-[#525252]">
                <span data-testid="universal-note">
                  This is a universal package. It can be used on any router, so you don&apos;t pick one here. When you
                  create vouchers, choose the router (or site) they should work on. It automatically covers
                  routers and sites you add later.
                </span>
              </div>
            ) : businessLocations.length === 0 ? (
              <>
                <p className="mb-2 text-xs text-[#737373]">
                  No sites configured yet, so pick routers directly.
                </p>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#525252]">Routers / MikroTiks</span>
                  <div className="flex gap-3 text-xs font-semibold text-blue-600">
                    <button type="button" onClick={() => update("routerIps", routers.map((r) => r.ip))} className="hover:underline">
                      Select all
                    </button>
                    <button type="button" onClick={() => update("routerIps", [])} className="hover:underline">
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid gap-2 rounded-xl border border-blue-200 bg-white p-3 sm:grid-cols-2">
                  {routers.map((router) => (
                    <label
                      key={router.ip}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-[#525252] hover:bg-blue-50"
                    >
                      <input
                        type="checkbox"
                        checked={form.routerIps.includes(router.ip)}
                        onChange={() => toggleRouter(router.ip)}
                        className="h-4 w-4 rounded border-blue-300 accent-blue-600"
                      />
                      {router.name.split(" (")[0]}
                    </label>
                  ))}
                  {routers.length === 0 && (
                    <p className="text-sm text-[#a3a3a3]">No routers available yet — add one first.</p>
                  )}
                </div>
              </>
            ) : (
              <>
                <label className="mb-3 block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#525252]">
                    1. Choose the site / business
                  </span>
                  <select
                    value={selectedSiteId}
                    onChange={(event) => handleSiteChange(event.target.value)}
                    className="h-11 w-full rounded-xl border-2 border-blue-300 bg-white px-3 text-sm font-semibold text-[#1a1a1a] outline-none focus:border-blue-500"
                  >
                    {businessLocations.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#525252]">
                    2. Choose the routers under{" "}
                    {businessLocations.find((s) => s.id === selectedSiteId)?.name ?? "this site"}
                  </span>
                  <div className="flex gap-3 text-xs font-semibold text-blue-600">
                    <button type="button" onClick={() => update("routerIps", siteRouterIps)} className="hover:underline">
                      Select all
                    </button>
                    <button type="button" onClick={() => update("routerIps", [])} className="hover:underline">
                      Clear
                    </button>
                  </div>
                </div>

                {siteRouters.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-blue-300 bg-white p-3 text-xs text-[#737373]">
                    This site has no routers yet — add one first, or choose a different site.
                  </div>
                ) : (
                  <div className="grid gap-2 rounded-xl border border-blue-200 bg-white p-3 sm:grid-cols-2">
                    {siteRouters.map((router) => (
                      <label
                        key={router.ip}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-[#525252] hover:bg-blue-50"
                      >
                        <input
                          type="checkbox"
                          checked={form.routerIps.includes(router.ip)}
                          onChange={() => toggleRouter(router.ip)}
                          className="h-4 w-4 rounded border-blue-300 accent-blue-600"
                        />
                        {router.name.split(" (")[0]}
                      </label>
                    ))}
                  </div>
                )}

                <p className="mt-2 text-xs font-semibold text-blue-700">
                  {form.routerIps.length === 0
                    ? "No routers selected yet."
                    : form.routerIps.length === siteRouterIps.length && siteRouterIps.length > 0
                      ? `Applied to the whole site — all ${siteRouterIps.length} router${siteRouterIps.length === 1 ? "" : "s"}.`
                      : `Applied to ${form.routerIps.length} of ${siteRouterIps.length} routers on this site.`}
                </p>
              </>
            )}
            {form.routerIps.length === 0 && (
              <span className="mt-1 block text-xs text-red-600">Select at least one router.</span>
            )}
            <span className="mt-2 block text-xs text-[#737373]">
              Every package must belong to at least one router. Customers on
              routers not selected here won&apos;t see this package.
            </span>
          </div>
            </>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#525252]">
                Duration <span className="text-red-500">*</span>
              </span>
              <input
                required
                type="number"
                min={1}
                value={form.durationValue}
                onChange={(event) =>
                  update("durationValue", Number(event.target.value))
                }
                className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#525252]">
                Unit <span className="text-red-500">*</span>
              </span>
              <select
                value={form.durationUnit}
                onChange={(event) =>
                  update("durationUnit", event.target.value as PackageDurationUnit)
                }
                className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
              >
                {DURATION_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">
              Description
            </span>
            <textarea
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              rows={2}
              placeholder="Optional description for this package"
              className="w-full rounded-xl border border-[#e6e6e6] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#1a1a1a]"
            />
          </label>
        </div>
      </section>

      {/* Speed & Performance */}
      <section className="rounded-2xl border-2 border-blue-100 bg-blue-50 p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        <SectionHeader
          icon={Gauge}
          title="Speed & Performance"
          subtitle="Configure speeds, limits and performance settings."
          color="bg-blue-500"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block" data-testid="download-field">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">Download speed</span>
            <div className="relative">
              <input
                data-testid="download-input"
                inputMode="decimal"
                value={downloadText}
                onChange={(event) => {
                  const text = event.target.value.replace(/[^0-9.]/g, "");
                  setDownloadText(text);
                  const amount = Number(text);
                  update("downloadMbps", text === "" ? 0 : amount > 0 ? amount : form.downloadMbps);
                }}
                placeholder="No limit"
                className={`h-11 w-full rounded-xl border bg-white px-3 pr-14 text-sm outline-none focus:border-[#1a1a1a] ${speedError ? "border-[#1a1a1a]" : "border-[#e6e6e6]"}`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#a3a3a3]">Mbps</span>
            </div>
            <span className="mt-1 block text-xs text-[#a3a3a3]">What customers get when browsing and streaming. Empty = no limit.</span>
          </label>

          <label className="block" data-testid="upload-field">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">Upload speed</span>
            <select
              data-testid="upload-input"
              value={String(form.uploadMbps)}
              onChange={(event) => update("uploadMbps", Number(event.target.value))}
              className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
            >
              {[...new Set([1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100, form.uploadMbps])]
                .filter((n) => n > 0)
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={String(n)}>
                    {n} Mbps{n === 5 ? " (default)" : ""}
                  </option>
                ))}
              <option value="0">No limit</option>
            </select>
            <span className="mt-1 block text-xs text-[#a3a3a3]">Sending photos, videos and calls. 5 Mbps suits most packages.</span>
          </label>

          <div className="sm:col-span-2">
            {speedError ? (
              <p data-testid="speed-error" className="rounded-lg bg-[#f3f1ec] p-2.5 text-xs font-semibold text-[#1a1a1a]">
                {speedError}
              </p>
            ) : (
              <p data-testid="speed-note" className="inline-flex rounded-lg bg-[#f4f4f4] px-2.5 py-1 text-xs font-bold text-[#111111]">
                Download {speedLabel(form.downloadMbps)} · Upload {speedLabel(form.uploadMbps)}
              </p>
            )}
          </div>

          <div className="block sm:col-span-2" data-testid="data-policy">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">Data Policy</span>
            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
              <input
                type="number"
                min={0}
                step="any"
                data-testid="data-cap-input"
                value={form.fupValue ?? ""}
                onChange={(event) => {
                  const text = event.target.value;
                  const amount = Number(text);
                  // Empty (or 0) means no cap: the package is unlimited.
                  update("fupValue", text === "" || !(amount > 0) ? null : amount);
                }}
                placeholder="Unlimited — leave empty, or enter an amount e.g. 10"
                className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
              />
              <select
                data-testid="data-cap-unit"
                value={form.fupUnit}
                onChange={(event) => update("fupUnit", event.target.value as "MB" | "GB")}
                disabled={form.fupValue === null}
                className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a] disabled:bg-[#f4f4f4] disabled:text-[#a3a3a3]"
              >
                <option value="MB">MB</option>
                <option value="GB">GB</option>
              </select>
            </div>
            <p className="mt-2 text-xs text-[#a3a3a3]" data-testid="data-policy-help">
              <strong className="text-[#525252]">Empty</strong> = unlimited data.{" "}
              <strong className="text-[#525252]">Enter a number</strong> = the package is limited to that amount of data.
            </p>
            <p
              data-testid="data-policy-note"
              className={`mt-2 inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${
                form.fupValue === null ? "bg-[#f4f4f4] text-[#111111]" : "bg-[#f3f1ec] text-[#111111]"
              }`}
            >
              {form.fupValue === null
                ? "Unlimited — no data cap, speed limits above still apply."
                : `Data cap: ${form.fupValue} ${form.fupUnit} — internet access stops once it is used up.`}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-[#e6e6e6] bg-white p-4" data-testid="package-allowance">
          <VoucherAllowanceFields
            subject="package"
            limitBy={form.limitBy ?? "both"}
            countFrom={form.countFrom ?? "signin"}
            hasData={form.fupValue !== null}
            onLimitBy={(value) => update("limitBy", value)}
            onCountFrom={(value) => update("countFrom", value)}
          />
          <p className="mt-3 text-xs text-[#a3a3a3]">Every voucher from this package follows this, including ones bought online.</p>
        </div>

        <div className="mt-5 rounded-xl border border-[#f4f4f4] bg-[#ffffff] p-4">
          <label className="mb-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-sm font-bold text-[#1a1a1a]">Throttle instead of cutting off</span>
              <p className="text-xs text-[#a3a3a3]">
                Once a user on this package reaches the data amount below,
                slow them down instead of stopping their access entirely.
                This applies to every voucher generated from this package.
              </p>
            </div>
            <button
              type="button"
              onClick={() => update("throttleEnabled", !form.throttleEnabled)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                form.throttleEnabled ? "bg-amber-500" : "bg-[#e6e6e6]"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  form.throttleEnabled ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </label>

          {form.throttleEnabled && (
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="mb-2 block text-xs font-semibold text-[#525252]">Throttle at</span>
                <input
                  type="number"
                  min={0}
                  value={form.throttleAtValue ?? ""}
                  onChange={(event) =>
                    update(
                      "throttleAtValue",
                      event.target.value === "" ? null : Number(event.target.value),
                    )
                  }
                  placeholder="e.g. 5"
                  className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold text-[#525252]">Unit</span>
                <select
                  value={form.throttleAtUnit}
                  onChange={(event) => update("throttleAtUnit", event.target.value as "MB" | "GB")}
                  className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
                >
                  <option value="MB">MB</option>
                  <option value="GB">GB</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold text-[#525252]">Throttled speed (Mbps)</span>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={form.throttleSpeedMbps}
                  onChange={(event) => update("throttleSpeedMbps", Number(event.target.value))}
                  className="h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
                />
              </label>
              <p className="text-xs text-[#a3a3a3] sm:col-span-3">
                E.g. "Throttle at 5 GB, speed 1 Mbps" — the user keeps
                browsing after 5 GB, just much slower, instead of being
                disconnected. Leave this off and the Data Cap above still
                works as a hard cutoff.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Pricing & Devices */}
      <section className="rounded-2xl border-2 border-emerald-100 bg-emerald-50 p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        <SectionHeader
          icon={Wallet}
          title="Pricing & Devices"
          subtitle="Set package pricing and device limits."
          color="bg-emerald-500"
        />

        <label className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-[#f4f4f4] bg-[#ffffff] px-4 py-3">
          <div>
            <span className="text-sm font-semibold text-[#525252]">
              Free Trial Package
            </span>
            <p className="text-xs text-[#a3a3a3]">
              Only one active free trial is allowed. Enabling this sets the
              price to 0.
            </p>
          </div>
          <Switch
            checked={form.freeTrial}
            color="pink"
            onChange={() => {
              const next = !form.freeTrial;
              update("freeTrial", next);
              if (next) update("price", `${sym()} 0.00`);
            }}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">
              Price of the package <span className="text-red-500">*</span>
            </span>
            <div className="flex overflow-hidden rounded-xl border border-[#e6e6e6] focus-within:border-[#1a1a1a]">
              <span className="flex items-center bg-[#ffffff] px-3 text-xs font-semibold text-[#737373]">
                {sym()}
              </span>
              <input
                required
                disabled={form.freeTrial}
                value={form.price}
                onChange={(event) => update("price", event.target.value)}
                placeholder={sym()}
                className="h-11 w-full px-3 text-sm outline-none disabled:bg-[#ffffff] disabled:text-[#a3a3a3]"
              />
            </div>
            <span className="mt-1 block text-xs text-[#a3a3a3]">
              Enter the package price.
            </span>
          </label>

          <div className="block sm:col-span-2" data-testid="device-mode">
            <span className="mb-2 block text-sm font-semibold text-[#525252]">
              Devices per voucher (shared users) <span className="text-red-500">*</span>
            </span>
            <div className="grid gap-2 sm:grid-cols-3">
              {([
                ["first", "One device only", "The first phone that logs in keeps the voucher. Nobody else can use the code."],
                ["switch", "One at a time", "Any of the customer's devices, but only one online. A new device takes over and the old one goes offline."],
                ["together", "Several at once", "Up to the number below online at the same time. When it is full, the next device is refused."],
              ] as const).map(([mode, title, text]) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`device-mode-${mode}`}
                  onClick={() => {
                    if (mode === "together") {
                      const n = form.devices > 1 ? form.devices : 2;
                      update("devices", n);
                      setDevicesText(String(n));
                    } else {
                      update("devices", 1);
                      setDevicesText("1");
                    }
                    update("deviceMode", mode);
                  }}
                  className={`rounded-xl border p-3 text-left transition ${deviceMode === mode ? "border-[#1a1a1a] bg-[#1a1a1a] text-white" : "border-[#e6e6e6] bg-white text-[#1a1a1a] hover:border-[#a3a3a3]"}`}
                >
                  <span className="block text-sm font-bold">{title}</span>
                  <span className={`mt-1 block text-xs ${deviceMode === mode ? "text-[#d4d4d4]" : "text-[#a3a3a3]"}`}>{text}</span>
                </button>
              ))}
            </div>
            {deviceMode === "together" && (
              <label className="mt-3 flex items-center gap-3 text-sm text-[#525252]">
                How many at the same time
                <input
                  type="number"
                  min={2}
                  step={1}
                  data-testid="devices-input"
                  value={devicesText}
                  onChange={(event) => {
                    const text = event.target.value;
                    setDevicesText(text);
                    const amount = Math.floor(Number(text));
                    update("devices", amount >= 2 ? amount : 2);
                  }}
                  onBlur={() => setDevicesText(String(form.devices))}
                  className="h-11 w-24 rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]"
                />
              </label>
            )}
            <span className="mt-2 block text-xs text-[#a3a3a3]">You can still change the number of devices per batch when creating vouchers.</span>
          </div>
        </div>

        <div data-testid="package-prune" className="mt-6 rounded-xl border border-[#e6e6e6] bg-white p-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              data-testid="package-prune-on"
              checked={form.pruneEnabled === true}
              onChange={(event) => update("pruneEnabled", event.target.checked)}
              className="mt-1 h-4 w-4 accent-[#1a1a1a]"
            />
            <span>
              <span className="block text-sm font-bold text-[#1a1a1a]">Prune vouchers on this package</span>
              <span className="mt-0.5 block text-xs text-[#737373]">
                A second check behind the router: as soon as a voucher has used up its days or its data, or the prune period
                below has passed since its first login, the user is signed out and cleared, and the voucher goes to the Trash
                (restorable for 7 days). New vouchers on this package start with this setting.
              </span>
            </span>
          </label>
          {form.pruneEnabled === true && (
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#525252]">
              Prune period
              <input
                type="number"
                min={1}
                max={3650}
                data-testid="package-prune-days"
                value={form.pruneAfterDays ?? defaultPruneDays(form)}
                onChange={(event) => update("pruneAfterDays", Math.max(1, Math.min(3650, Math.floor(Number(event.target.value) || 1))))}
                className="h-10 w-24 rounded-lg border border-[#d4d4d4] bg-white px-2 text-center text-sm outline-none focus:border-[#1a1a1a]"
              />
              days after the first login
              <span className="w-full text-xs text-[#a3a3a3]">
                Matches the package length ({defaultPruneDays(form)} day{defaultPruneDays(form) === 1 ? "" : "s"}) unless you change it.
              </span>
            </label>
          )}
        </div>
      </section>

      {/* Advanced Features — plain toggles, single section */}
      <PackageCapabilities form={form} update={update} actingAgent={actingAgent} />

      {/* Availability & Visibility — controls beside a live customer preview */}
      <PackageStorefront form={form} update={update} />

      <div className="flex flex-wrap gap-3 rounded-2xl border-2 border-dashed border-[#e6e6e6] bg-[#ffffff] p-5">
        <button
          type="submit"
          disabled={!hasValidTargets || priceOverCap || !!speedError}
          className="rounded-full bg-emerald-600 px-7 py-3 text-sm font-bold text-white  transition hover:-translate-y-0.5 hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
        >
          {submitLabel}
        </button>
        {onSubmitAndCreateAnother && (
          <button
            type="button"
            onClick={handleSubmitAndCreateAnother}
            disabled={!hasValidTargets || priceOverCap || !!speedError}
            className="rounded-full border-2 border-blue-400 bg-white px-7 py-3 text-sm font-bold text-blue-600 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create &amp; create another
          </button>
        )}
      </div>
    </form>
  );
}
