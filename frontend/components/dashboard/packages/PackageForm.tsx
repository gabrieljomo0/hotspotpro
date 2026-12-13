"use client";

// The full package creation/editing form — used both by "Create Package"
// and by "Edit" on an existing package (the same form, just pre-filled).
// Seven short numbered cards: Basics, Where it's sold, Validity, Speed & data,
// Devices, Advanced features (PackageCapabilities) and Visibility
// (PackageStorefront, with a live preview). Explanations sit behind (i) buttons.
// The parent page passes in an initial value and an onSubmit callback —
// this component doesn't talk to the shared dashboard state directly.

import { localizeAmountString, sym } from "@/components/dashboard/shared/currency";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { InfoTip } from "../shared/InfoTip";
import { joinDuration, splitDuration, type DurationParts, type ValidityMode } from "./duration";

import type {
  PackageInput,
  BusinessLocation,
  AgentProfile,
} from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { PackageCapabilities } from "./PackageCapabilities";
import { VoucherAllowanceFields } from "../vouchers/VoucherAllowanceFields";
import { PackageStorefront } from "./PackageStorefront";

export const DEFAULT_FORM: PackageInput = {
  name: "",
  description: "",
  durationValue: 1,
  durationUnit: "Days",
  uploadMbps: 10,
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
  lockedRouterIp: null,
};

// One section of the form: a plain white card with a small number, a title and an (i).
function Card({
  step,
  title,
  info,
  children,
  testId,
}: {
  step: number;
  title: string;
  info?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section data-testid={testId} className="rounded-2xl border border-line bg-surface p-5 md:p-6">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-black text-on-primary">
          {step}
        </span>
        <h3 className="text-base font-bold text-ink">{title}</h3>
        {info && <InfoTip label={`About ${title.toLowerCase()}`}>{info}</InfoTip>}
      </div>
      {children}
    </section>
  );
}

function FieldLabel({ children, info, required }: { children: ReactNode; info?: ReactNode; required?: boolean }) {
  return (
    <span className="mb-1.5 flex items-center gap-1 text-sm font-semibold text-ink-2">
      {children}
      {required && <span className="text-red-500">*</span>}
      {info && <InfoTip label="More information">{info}</InfoTip>}
    </span>
  );
}

// A row of buttons where exactly one is chosen.
function Segmented<T extends string>({
  value,
  options,
  onChange,
  testIdPrefix,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  testIdPrefix?: string;
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1 rounded-xl bg-soft p-1">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          data-testid={testIdPrefix ? `${testIdPrefix}-${key}` : undefined}
          onClick={() => onChange(key)}
          className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold transition ${
            value === key ? "bg-primary text-on-primary shadow-sm" : "text-muted hover:bg-surface hover:text-ink"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-[#16a34a]" : "bg-line"}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

const SPEEDS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100];
const inputClass = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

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
  // Validity: days, time, or days + time. Saved as one number + unit.
  const [validity, setValidity] = useState<DurationParts>(() => splitDuration(form.durationValue, form.durationUnit));
  const validityOk = joinDuration(validity) !== null;
  function changeValidity(next: Partial<DurationParts>) {
    const merged = { ...validity, ...next };
    setValidity(merged);
    const joined = joinDuration(merged);
    if (joined) setForm((current) => ({ ...current, ...joined }));
  }
  // Keep the boxes in step when the form is reset (e.g. "create another").
  const durationKey = `${form.durationValue}|${form.durationUnit}`;
  const [syncedDurationKey, setSyncedDurationKey] = useState(durationKey);
  if (syncedDurationKey !== durationKey) {
    setSyncedDurationKey(durationKey);
    const joined = joinDuration(validity);
    if (joined && (joined.durationValue !== form.durationValue || joined.durationUnit !== form.durationUnit)) {
      setValidity(splitDuration(form.durationValue, form.durationUnit));
    }
  }
  function setMode(mode: ValidityMode) {
    changeValidity({
      mode,
      days: mode !== "time" && validity.days < 1 ? 1 : validity.days,
      hours: mode !== "days" && validity.hours < 1 && validity.minutes < 1 ? 1 : validity.hours,
    });
  }

  // Speed: one choice, the same for download and upload.
  const sameSpeed = form.downloadMbps === form.uploadMbps;
  const speedValue = sameSpeed ? String(form.downloadMbps) : "custom";
  const speedError = "";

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
  // Locked to one router: vouchers from this package always go on it.
  const lockedRouter = !actingAgent && form.lockedRouterIp ? routers.find((r) => r.ip === form.lockedRouterIp) ?? null : null;
  const lockOn = !actingAgent && form.lockedRouterIp != null;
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
        lockedRouterIp: null,
        applySiteId: agentSiteId,
        applyToAllSites: false,
      };
    }
    if (lockedRouter) {
      return { ...form, routerIps: [lockedRouter.ip], applySiteId: lockedRouter.siteId ?? null, applyToAllSites: false };
    }
    if (applyScope === "all") {
      return { ...form, lockedRouterIp: null, routerIps: allRouterIps, applySiteId: null, applyToAllSites: true };
    }
    return {
      ...form,
      lockedRouterIp: null,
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
    if (finalInput.routerIps.length === 0 || !validityOk || (lockOn && !lockedRouter)) return;
    if (isAgentPriceOverCap(finalInput) || speedError) return;
    onSubmit(finalInput);
  }

  function handleSubmitAndCreateAnother(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0 || !validityOk || (lockOn && !lockedRouter)) return;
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

  const hasValidTargets = (lockOn ? !!lockedRouter : form.routerIps.length > 0) && validityOk;
  const priceOverCap = isAgentPriceOverCap(form);


  const routerName = (ip: string) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip;
  function renderRouterPills(list: RouterInfo[]) {
    return (
      <div className="flex flex-wrap gap-2">
        {list.map((router) => {
          const on = form.routerIps.includes(router.ip);
          return (
            <button
              key={router.ip}
              type="button"
              aria-pressed={on}
              data-testid="router-pill"
              onClick={() => toggleRouter(router.ip)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
                on ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"
              }`}
            >
              {on ? "✓ " : ""}
              {router.name.split(" (")[0]}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pb-2">
      {/* 1. Basics */}
      <Card step={1} title="Basics" testId="package-basics">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <FieldLabel required>Name</FieldLabel>
            <input
              required
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="e.g. Daily Unlimited"
              className={inputClass}
            />
          </label>

          <label className="block">
            <FieldLabel required>Price</FieldLabel>
            <div className="flex overflow-hidden rounded-xl border border-line focus-within:border-focus">
              <span className="flex items-center bg-soft px-3 text-xs font-semibold text-muted">{sym()}</span>
              <input
                required
                disabled={form.freeTrial}
                value={form.price}
                onChange={(event) => update("price", event.target.value)}
                placeholder="0.00"
                className="h-11 w-full bg-surface px-3 text-sm outline-none disabled:text-faint"
              />
            </div>
          </label>

          <div className="flex items-end">
            <div className="flex h-11 w-full items-center justify-between gap-3 rounded-xl border border-line px-3">
              <span className="flex items-center gap-1 text-sm font-semibold text-ink-2">
                Free trial
                <InfoTip label="About free trial">Only one free trial can be active. Turning this on sets the price to 0.</InfoTip>
              </span>
              <Switch
                label="Free trial"
                checked={form.freeTrial}
                onChange={() => {
                  const next = !form.freeTrial;
                  update("freeTrial", next);
                  if (next) update("price", `${sym()} 0.00`);
                }}
              />
            </div>
          </div>

          <label className="block sm:col-span-2">
            <FieldLabel>Description</FieldLabel>
            <textarea
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              rows={2}
              placeholder="Optional"
              className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none focus:border-focus"
            />
          </label>
        </div>
      </Card>

      {/* 2. Where it's sold */}
      <Card
        step={2}
        title="Where it's sold"
        testId="package-where"
        info={
          actingAgent
            ? "Your package goes on the router your admin gave you."
            : "Choose the routers that sell this package. Customers on other routers won't see it. Universal works on any router, including ones you add later; you pick the router when you make vouchers."
        }
      >
        {actingAgent ? (
          <div
            data-testid="agent-router-note"
            className={`rounded-xl border p-3 text-sm ${agentRouterIp ? "border-line bg-soft text-ink-2" : "border-red-200 bg-red-50 text-red-700"}`}
          >
            {agentRouterIp
              ? `On your router: ${routerName(agentRouterIp)}`
              : "Your admin hasn't given you a router yet, so you can't create a package. Ask them to assign one."}
          </div>
        ) : (
          <div className="space-y-4">
            {!lockOn && (
              <>
                <Segmented
                  value={applyScope}
                  onChange={handleScopeChange}
                  options={[
                    ["router", "Chosen routers"],
                    ["all", "Universal (any router)"],
                  ] as const}
                  testIdPrefix="package-scope"
                />

                {applyScope === "all" ? (
                  <p data-testid="universal-note" className="text-sm text-muted">
                    Works on every router. Pick the router when you make vouchers.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {businessLocations.length > 0 && (
                      <label className="block">
                        <FieldLabel>Site</FieldLabel>
                        <select value={selectedSiteId} onChange={(event) => handleSiteChange(event.target.value)} className={inputClass}>
                          {businessLocations.map((site) => (
                            <option key={site.id} value={site.id}>
                              {site.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {(() => {
                      const list = businessLocations.length > 0 ? siteRouters : routers;
                      const listIps = list.map((r) => r.ip);
                      return (
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <FieldLabel required>Routers</FieldLabel>
                            {list.length > 1 && (
                              <div className="flex gap-3 text-xs font-semibold text-link">
                                <button type="button" onClick={() => update("routerIps", listIps)} className="hover:underline">
                                  Select all
                                </button>
                                <button type="button" onClick={() => update("routerIps", [])} className="hover:underline">
                                  Clear
                                </button>
                              </div>
                            )}
                          </div>
                          {list.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-line p-3 text-sm text-faint">
                              {businessLocations.length > 0 ? "No routers on this site yet." : "No routers yet. Add one first."}
                            </p>
                          ) : (
                            renderRouterPills(list)
                          )}
                          <p className="mt-2 text-xs text-muted">
                            {form.routerIps.length === 0 ? (
                              <span className="font-semibold text-red-600">Select at least one router.</span>
                            ) : form.routerIps.length === list.length && list.length > 1 ? (
                              `All ${list.length} routers${businessLocations.length > 0 ? " on this site" : ""}.`
                            ) : (
                              `${form.routerIps.length} of ${list.length} selected.`
                            )}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 ${form.applyToAllAgents ? "border-focus bg-tint" : "border-line"}`}>
                <input
                  type="checkbox"
                  data-testid="apply-all-agents"
                  checked={Boolean(form.applyToAllAgents)}
                  onChange={(event) => update("applyToAllAgents", event.target.checked)}
                  className="h-4 w-4 accent-focus"
                />
                <span className="text-sm font-semibold text-ink">All agents can sell it</span>
                <InfoTip label="About all agents">Every agent can sell this package on whichever router they are on, including agents you add later.</InfoTip>
              </label>

              <label className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 ${lockOn ? "border-focus bg-tint" : "border-line"}`}>
                <input
                  type="checkbox"
                  data-testid="lock-router"
                  checked={lockOn}
                  onChange={(event) =>
                    update(
                      "lockedRouterIp",
                      event.target.checked ? (form.routerIps.find((ip) => routers.some((r) => r.ip === ip)) ?? routers[0]?.ip ?? "") : null,
                    )
                  }
                  className="h-4 w-4 accent-focus"
                />
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Lock size={14} />
                  Lock to one router
                </span>
                <InfoTip label="About locking to a router" align="right">
                  The package belongs to one router only. When you make vouchers from it, that router is picked for you and can&apos;t be changed.
                </InfoTip>
              </label>
            </div>

            {lockOn && (
              <label className="block" data-testid="lock-router-field">
                <FieldLabel required>Locked router</FieldLabel>
                <select
                  data-testid="lock-router-select"
                  value={form.lockedRouterIp ?? ""}
                  onChange={(event) => update("lockedRouterIp", event.target.value)}
                  className={inputClass}
                >
                  {!lockedRouter && <option value="">Choose a router</option>}
                  {businessLocations.map((site) => {
                    const list = routers.filter((r) => r.siteId === site.id);
                    return list.length === 0 ? null : (
                      <optgroup key={site.id} label={site.name}>
                        {list.map((r) => (
                          <option key={r.ip} value={r.ip}>
                            {r.name.split(" (")[0]}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                  {routers
                    .filter((r) => !businessLocations.some((s) => s.id === r.siteId))
                    .map((r) => (
                      <option key={r.ip} value={r.ip}>
                        {r.name.split(" (")[0]}
                      </option>
                    ))}
                </select>
                {!lockedRouter && <span className="mt-1 block text-xs font-semibold text-red-600">Choose the router to lock to.</span>}
              </label>
            )}
          </div>
        )}
      </Card>

      {/* 3. Validity */}
      <Card
        step={3}
        title="Validity"
        testId="package-validity"
        info="How long the package lasts. Days: whole days (e.g. 2 days). Time: hours and minutes (e.g. 3 hours). Days + time: both (e.g. 1 day 6 hours)."
      >
        <Segmented
          value={validity.mode}
          onChange={setMode}
          options={[
            ["days", "Days"],
            ["time", "Time"],
            ["both", "Days + time"],
          ] as const}
          testIdPrefix="validity"
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {validity.mode !== "time" && (
            <label className="block" data-testid="validity-days-field">
              <FieldLabel>Days</FieldLabel>
              <div className="relative">
                <input
                  type="number"
                  min={validity.mode === "days" ? 1 : 0}
                  data-testid="validity-days-input"
                  value={validity.days}
                  onChange={(event) => changeValidity({ days: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                  className={`${inputClass} pr-14`}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-faint">
                  {validity.days === 1 ? "day" : "days"}
                </span>
              </div>
            </label>
          )}
          {validity.mode !== "days" && (
            <>
              <label className="block" data-testid="validity-hours-field">
                <FieldLabel>Hours</FieldLabel>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    data-testid="validity-hours-input"
                    value={validity.hours}
                    onChange={(event) => changeValidity({ hours: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                    className={`${inputClass} pr-14`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-faint">
                    {validity.hours === 1 ? "hour" : "hours"}
                  </span>
                </div>
              </label>
              <label className="block" data-testid="validity-minutes-field">
                <FieldLabel>Minutes</FieldLabel>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={59}
                    data-testid="validity-minutes-input"
                    value={validity.minutes}
                    onChange={(event) => changeValidity({ minutes: Math.max(0, Math.min(59, Math.floor(Number(event.target.value) || 0))) })}
                    className={`${inputClass} pr-14`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-faint">min</span>
                </div>
              </label>
            </>
          )}
        </div>
        {!validityOk && <p className="mt-2 text-xs font-semibold text-red-600">Enter how long the package lasts.</p>}
      </Card>

      {/* 4. Speed & data */}
      <Card
        step={4}
        title="Speed & data"
        testId="package-speed"
        info="The speed you choose is used for both download and upload. Leave the data limit empty for unlimited data."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block" data-testid="speed-field">
            <FieldLabel>Speed</FieldLabel>
            <select
              data-testid="speed-select"
              value={speedValue}
              onChange={(event) => {
                const n = Number(event.target.value);
                setForm((current) => ({ ...current, downloadMbps: n, uploadMbps: n }));
              }}
              className={inputClass}
            >
              {!sameSpeed && (
                <option value="custom" disabled>
                  ↓ {form.downloadMbps || "No limit"} / ↑ {form.uploadMbps || "No limit"} Mbps (current)
                </option>
              )}
              {[...new Set([...SPEEDS, ...(sameSpeed && form.downloadMbps > 0 ? [form.downloadMbps] : [])])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={String(n)}>
                    {n} Mbps
                  </option>
                ))}
              <option value="0">No limit</option>
            </select>
            <span data-testid="speed-note" className="mt-1 block text-xs text-muted">
              ↓ {form.downloadMbps > 0 ? `${form.downloadMbps} Mbps` : "No limit"} · ↑ {form.uploadMbps > 0 ? `${form.uploadMbps} Mbps` : "No limit"}
            </span>
          </label>

          <div className="block" data-testid="data-policy">
            <FieldLabel info="Empty means unlimited data. Enter an amount and the package stops once that much data is used.">Data limit</FieldLabel>
            <div className="grid grid-cols-[1fr_88px] gap-2">
              <input
                type="number"
                min={0}
                step="any"
                data-testid="data-cap-input"
                value={form.fupValue ?? ""}
                onChange={(event) => {
                  const text = event.target.value;
                  const amount = Number(text);
                  update("fupValue", text === "" || !(amount > 0) ? null : amount);
                }}
                placeholder="Unlimited"
                className={inputClass}
              />
              <select
                data-testid="data-cap-unit"
                value={form.fupUnit}
                onChange={(event) => update("fupUnit", event.target.value as "MB" | "GB")}
                disabled={form.fupValue === null}
                className={`${inputClass} disabled:bg-soft disabled:text-faint`}
              >
                <option value="MB">MB</option>
                <option value="GB">GB</option>
              </select>
            </div>
            <span data-testid="data-policy-note" className="mt-1 block text-xs text-muted">
              {form.fupValue === null ? "Unlimited data" : `Stops after ${form.fupValue} ${form.fupUnit}`}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-line-soft bg-soft/40 p-4" data-testid="package-allowance">
          <VoucherAllowanceFields
            subject="package"
            limitBy={form.limitBy ?? "both"}
            countFrom={form.countFrom ?? "signin"}
            hasData={form.fupValue !== null}
            onLimitBy={(value) => update("limitBy", value)}
            onCountFrom={(value) => update("countFrom", value)}
          />
        </div>
      </Card>

      {/* 5. Devices */}
      <Card
        step={5}
        title="Devices"
        testId="device-mode"
        info={
          <>
            <b>One device:</b> the first phone that logs in keeps the voucher.
            <br />
            <b>One at a time:</b> any device, but only one online; a new device takes over.
            <br />
            <b>Several at once:</b> up to the number you set, at the same time.
            <br />
            You can still change this per batch when making vouchers.
          </>
        }
      >
        <Segmented
          value={deviceMode}
          onChange={(mode) => {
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
          options={[
            ["first", "One device"],
            ["switch", "One at a time"],
            ["together", "Several at once"],
          ] as const}
          testIdPrefix="device-mode"
        />
        {deviceMode === "together" && (
          <label className="mt-3 flex items-center gap-3 text-sm font-semibold text-ink-2">
            How many at once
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
              className="h-10 w-24 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>
        )}
      </Card>

      {/* 6. Advanced features */}
      <PackageCapabilities form={form} update={update} actingAgent={actingAgent} step={6} />

      {/* 7. Visibility, with a live preview */}
      <PackageStorefront form={form} update={update} step={7} />

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface/95 p-3 shadow-[0_8px_24px_rgba(26,26,26,0.12)] backdrop-blur">
        <button
          type="submit"
          disabled={!hasValidTargets || priceOverCap || !!speedError}
          className="rounded-full bg-primary px-7 py-2.5 text-sm font-bold text-on-primary transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitLabel}
        </button>
        {onSubmitAndCreateAnother && (
          <button
            type="button"
            onClick={handleSubmitAndCreateAnother}
            disabled={!hasValidTargets || priceOverCap || !!speedError}
            className="rounded-full border border-line-strong bg-surface px-6 py-2.5 text-sm font-bold text-ink transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create &amp; add another
          </button>
        )}
        {!hasValidTargets && (
          <span className="text-xs text-muted">
            {!validityOk ? "Set the validity first." : lockOn ? "Choose the locked router first." : "Choose at least one router first."}
          </span>
        )}
      </div>
    </form>
  );
}
