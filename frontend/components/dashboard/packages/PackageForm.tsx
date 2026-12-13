"use client";

// The full package creation/editing form — used both by "Create Package"
// and by "Edit" on an existing package (the same form, just pre-filled).
// Six short numbered cards: Basics, Where it's sold, Time & data, Speed &
// devices, Advanced features (PackageCapabilities) and Visibility
// (PackageStorefront, with a live preview). Explanations sit behind (i) buttons.
// The parent page passes in an initial value and an onSubmit callback —
// this component doesn't talk to the shared dashboard state directly.

import { localizeAmountString, sym } from "@/components/dashboard/shared/currency";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { InfoTip } from "../shared/InfoTip";
import { joinDuration, splitDuration, type DurationParts, type ValidityMode, type TimeUnit } from "./duration";

import type {
  PackageInput,
  BusinessLocation,
  AgentProfile,
} from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { PackageCapabilities } from "./PackageCapabilities";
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
  lockedRouterIps: null,
  limitBy: "days",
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
    <section data-testid={testId} className="rounded-2xl border border-line bg-surface p-4 md:p-5">
      <div className="mb-3 flex items-center gap-2.5">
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
          className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-bold transition ${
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
const inputClass = "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

// A small on/off chip: a tick box with a short label and an (i).
function OptionChip({
  checked,
  onChange,
  label,
  info,
  testId,
  icon,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  info: ReactNode;
  testId: string;
  icon?: ReactNode;
}) {
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
        checked ? "border-focus bg-tint text-ink" : "border-line text-ink-2 hover:border-line-strong"
      }`}
    >
      <input type="checkbox" data-testid={testId} checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-focus" />
      {icon}
      {label}
      <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip>
    </label>
  );
}

// Small choice buttons inside a card row (lighter than Segmented).
function MiniChoice<T extends string>({
  value,
  options,
  onChange,
  testIdPrefix,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  testIdPrefix: string;
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1 rounded-lg bg-soft p-0.5 text-xs font-bold">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          data-testid={`${testIdPrefix}-${key}`}
          onClick={() => onChange(key)}
          className={`rounded-md px-2.5 py-1 transition ${value === key ? "bg-primary text-on-primary" : "text-muted hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const pillClass = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm font-semibold transition ${
    on ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"
  }`;

export function PackageForm({
  initialValues,
  submitLabel,
  onSubmit,
  onSubmitAndCreateAnother,
  routers,
  businessLocations,
  actingAgent,
  agents = [],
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
  /** Admin side: the agents a package can be pushed to. */
  agents?: AgentProfile[];
}) {
  // An agent never picks a router or site: they sell on the router the admin
  // put them on, so their packages are tied to that router automatically.
  const agentRouterIp = actingAgent?.routerIp ?? null;
  const agentSiteId = agentRouterIp ? routers.find((r) => r.ip === agentRouterIp)?.siteId ?? null : null;

  const [form, setForm] = useState<PackageInput>(() => {
    const initialSiteId = initialValues?.applySiteId ?? businessLocations[0]?.id ?? "";
    const siteRouters = routers.filter((r) => r.siteId === initialSiteId).map((r) => r.ip);
    const merged: PackageInput = {
      ...DEFAULT_FORM,
      routerIps: initialValues?.routerIps ?? (siteRouters.length > 0 ? siteRouters : routers[0] ? [routers[0].ip] : []),
      ...initialValues,
      ...(actingAgent ? { routerIps: agentRouterIp ? [agentRouterIp] : [] } : {}),
      // Saved prices carry the symbol they were saved with — show them in
      // the currency that is active now.
      ...(initialValues?.price ? { price: localizeAmountString(initialValues.price) } : {}),
    };
    // "Days and data" with no data amount works exactly like time only: show it that way.
    if (merged.limitBy === undefined || (merged.limitBy === "both" && merged.fupValue === null)) merged.limitBy = "days";
    return merged;
  });

  // Validity: days, time, or days + time. Saved as one number + unit.
  const [validity, setValidity] = useState<DurationParts>(() => splitDuration(form.durationValue, form.durationUnit));
  const usesTime = form.limitBy !== "data";
  const usesData = form.limitBy !== "days";
  const validityOk = !usesTime || joinDuration(validity) !== null;
  const dataOk = !usesData || (form.fupValue !== null && form.fupValue > 0);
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
      time: mode !== "days" && validity.time < 1 ? 1 : validity.time,
    });
  }

  // Speed: one choice, the same for download and upload.
  const sameSpeed = form.downloadMbps === form.uploadMbps;
  const speedValue = sameSpeed ? String(form.downloadMbps) : "custom";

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
  // Locked: vouchers from this package always go on the chosen routers.
  const [lockOn, setLockOn] = useState(
    () => !actingAgent && !initialValues?.applyToAllSites && Boolean(initialValues?.lockedRouterIps?.length || initialValues?.lockedRouterIp),
  );
  const [pushOpen, setPushOpen] = useState(() => (initialValues?.pushedToAgentIds?.length ?? 0) > 0);

  const siteRouters = routers.filter((r) => r.siteId === selectedSiteId);
  const siteRouterIps = siteRouters.map((r) => r.ip);
  const allRouterIps = routers.map((r) => r.ip);
  const pushableAgents = agents.filter((a) => !a.isDefault);
  const pushedIds = form.pushedToAgentIds ?? [];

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

  function toggleAgent(id: string) {
    update("pushedToAgentIds", pushedIds.includes(id) ? pushedIds.filter((a) => a !== id) : [...pushedIds, id]);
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
      setLockOn(false);
      update("routerIps", allRouterIps);
    } else {
      update("routerIps", siteRouterIps.length > 0 ? siteRouterIps : routers[0] ? [routers[0].ip] : []);
    }
  }

  function resolveScopedInput(): PackageInput {
    const base = { ...form, lockedRouterIp: null };
    if (actingAgent) {
      return {
        ...base,
        routerIps: agentRouterIp ? [agentRouterIp] : [],
        lockedRouterIps: null,
        applySiteId: agentSiteId,
        applyToAllSites: false,
      };
    }
    if (applyScope === "all") {
      return { ...base, lockedRouterIps: null, routerIps: allRouterIps, applySiteId: null, applyToAllSites: true };
    }
    return {
      ...base,
      lockedRouterIps: lockOn ? form.routerIps : null,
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

  const hasValidTargets = form.routerIps.length > 0 && validityOk && dataOk;
  const priceOverCap = isAgentPriceOverCap(form);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0 || !validityOk || !dataOk) return;
    if (isAgentPriceOverCap(finalInput)) return;
    onSubmit(finalInput);
  }

  function handleSubmitAndCreateAnother(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0 || !validityOk || !dataOk) return;
    if (isAgentPriceOverCap(finalInput)) return;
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
    setLockOn(false);
    setPushOpen(false);
  }

  const routerName = (ip: string) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip;
  const routerList = businessLocations.length > 0 ? siteRouters : routers;
  const blockedReason = !validityOk
    ? "Set how long it lasts first."
    : !dataOk
      ? "Enter the data amount first."
      : form.routerIps.length === 0
        ? "Choose at least one router first."
        : "";
  const showPush = !actingAgent && !form.applyToAllAgents && pushableAgents.length > 0;

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pb-2">
      {/* 1. Basics */}
      <Card step={1} title="Basics" testId="package-basics">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto]">
          <label className="block">
            <FieldLabel required>Name</FieldLabel>
            <input
              required
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="e.g. Daily Unlimited, 2 Hours, Weekly 10GB"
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
                placeholder="e.g. 5"
                className="h-10 w-full bg-surface px-3 text-sm outline-none disabled:text-faint"
              />
            </div>
          </label>
          <div className="block">
            <FieldLabel info="Only one free trial can be active. Turning this on sets the price to 0.">Free trial</FieldLabel>
            <div className="flex h-10 items-center">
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
          <input
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            placeholder="Description (optional), e.g. Unlimited browsing for 24 hours"
            aria-label="Description"
            className={`${inputClass} sm:col-span-3`}
          />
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
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <MiniChoice
                value={applyScope}
                onChange={handleScopeChange}
                options={[
                  ["router", "Chosen routers"],
                  ["all", "Universal (any router)"],
                ] as const}
                testIdPrefix="package-scope"
              />
              {applyScope === "router" && businessLocations.length > 0 && (
                <select
                  aria-label="Site"
                  value={selectedSiteId}
                  onChange={(event) => handleSiteChange(event.target.value)}
                  className="h-8 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus"
                >
                  {businessLocations.map((site) => (
                    <option key={site.id} value={site.id}>
                      Site: {site.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {applyScope === "all" ? (
              <p data-testid="universal-note" className="text-sm text-muted">
                Works on every router. Pick the router when you make vouchers.
              </p>
            ) : routerList.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-3 text-sm text-faint">
                {businessLocations.length > 0 ? "No routers on this site yet." : "No routers yet. Add one first."}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {routerList.map((router) => {
                  const on = form.routerIps.includes(router.ip);
                  return (
                    <button
                      key={router.ip}
                      type="button"
                      aria-pressed={on}
                      data-testid="router-pill"
                      onClick={() => toggleRouter(router.ip)}
                      className={pillClass(on)}
                    >
                      {on ? "✓ " : ""}
                      {router.name.split(" (")[0]}
                    </button>
                  );
                })}
                {routerList.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      update("routerIps", form.routerIps.length === routerList.length ? [] : routerList.map((r) => r.ip))
                    }
                    className="text-xs font-semibold text-link hover:underline"
                  >
                    {form.routerIps.length === routerList.length ? "Clear" : "Select all"}
                  </button>
                )}
                {form.routerIps.length === 0 && <span className="text-xs font-semibold text-red-600">Select at least one router.</span>}
              </div>
            )}

            <div id="push-to-agents" className="flex scroll-mt-24 flex-wrap gap-2 border-t border-line-soft pt-3">
              {applyScope === "router" && (
                <OptionChip
                  testId="lock-router"
                  checked={lockOn}
                  onChange={setLockOn}
                  icon={<Lock size={13} />}
                  label={form.routerIps.length > 1 ? `Lock to these ${form.routerIps.length} routers` : "Lock to this router"}
                  info="Vouchers made from this package always go on the routers you ticked above. They are filled in for you on the Vouchers page and can't be changed there."
                />
              )}
              <OptionChip
                testId="apply-all-agents"
                checked={Boolean(form.applyToAllAgents)}
                onChange={(next) => update("applyToAllAgents", next)}
                label="All agents"
                info="Every agent can sell this package on whichever router they are on, including agents you add later."
              />
              {showPush && (
                <OptionChip
                  testId="push-agents-toggle"
                  checked={pushOpen || pushedIds.length > 0}
                  onChange={(next) => {
                    setPushOpen(next);
                    if (!next) update("pushedToAgentIds", []);
                  }}
                  label={pushedIds.length > 0 ? `Push to agents (${pushedIds.length})` : "Push to agents"}
                  info="Give chosen agents this package, even if their router isn't one of the routers above. They don't need permission to create packages to sell it."
                />
              )}
            </div>

            {showPush && (pushOpen || pushedIds.length > 0) && (
              <div data-testid="push-to-agents" className="flex flex-wrap gap-2">
                {pushableAgents.map((agent) => {
                  const on = pushedIds.includes(agent.id);
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      aria-pressed={on}
                      data-testid="push-agent-pill"
                      onClick={() => toggleAgent(agent.id)}
                      className={pillClass(on)}
                    >
                      {on ? "✓ " : ""}
                      {agent.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 3. Time & data */}
      <Card
        step={3}
        title="Time & data"
        testId="package-time-data"
        info={
          <>
            <b>Time:</b> the package ends after the days or hours you set. No data limit.
            <br />
            <b>Data:</b> the package ends when the data is used up. No time limit.
            <br />
            <b>Time + data:</b> it ends when either one runs out.
          </>
        }
      >
        <Segmented
          value={form.limitBy ?? "days"}
          onChange={(value) => update("limitBy", value)}
          options={[
            ["days", "Time"],
            ["data", "Data"],
            ["both", "Time + data"],
          ] as const}
          testIdPrefix="uses"
        />

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {usesTime && (
            <div data-testid="time-fields" className={`rounded-xl bg-soft/50 p-3 ${usesData ? "" : "sm:col-span-2"}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink-2">How long</span>
                <span className="ml-auto">
                  <MiniChoice
                    value={validity.mode}
                    onChange={setMode}
                    options={[
                      ["days", "Days"],
                      ["time", "Hours / min"],
                      ["both", "Days + time"],
                    ] as const}
                    testIdPrefix="validity"
                  />
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {validity.mode !== "time" && (
                  <div className="relative w-32">
                    <input
                      type="number"
                      min={validity.mode === "days" ? 1 : 0}
                      aria-label="Days"
                      data-testid="validity-days-input"
                      value={validity.days}
                      onChange={(event) => changeValidity({ days: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                      className={`${inputClass} pr-12`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-faint">
                      {validity.days === 1 ? "day" : "days"}
                    </span>
                  </div>
                )}
                {validity.mode !== "days" && (
                  <div className="flex w-44 overflow-hidden rounded-xl border border-line focus-within:border-focus">
                    <input
                      type="number"
                      min={0}
                      aria-label="Time"
                      data-testid="validity-time-input"
                      value={validity.time}
                      onChange={(event) => changeValidity({ time: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                      className="h-10 w-full min-w-0 bg-surface px-3 text-sm outline-none"
                    />
                    <select
                      aria-label="Time unit"
                      data-testid="validity-time-unit"
                      value={validity.timeUnit}
                      onChange={(event) => changeValidity({ timeUnit: event.target.value as TimeUnit })}
                      className="h-10 border-l border-line bg-soft px-2 text-sm font-semibold text-ink-2 outline-none"
                    >
                      <option value="Hours">hours</option>
                      <option value="Minutes">minutes</option>
                    </select>
                  </div>
                )}
              </div>
              {!validityOk && <p className="mt-2 text-xs font-semibold text-red-600">Enter how long the package lasts.</p>}
            </div>
          )}

          {usesData && (
            <div data-testid="data-policy" className={`rounded-xl bg-soft/50 p-3 ${usesTime ? "" : "sm:col-span-2"}`}>
              <span className="mb-2 block text-sm font-semibold text-ink-2">How much data</span>
              <div className="flex w-44 overflow-hidden rounded-xl border border-line focus-within:border-focus">
                <input
                  type="number"
                  min={0}
                  step="any"
                  aria-label="Data amount"
                  data-testid="data-cap-input"
                  value={form.fupValue ?? ""}
                  onChange={(event) => {
                    const text = event.target.value;
                    const amount = Number(text);
                    update("fupValue", text === "" || !(amount > 0) ? null : amount);
                  }}
                  placeholder="e.g. 5"
                  className="h-10 w-full min-w-0 bg-surface px-3 text-sm outline-none"
                />
                <select
                  aria-label="Data unit"
                  data-testid="data-cap-unit"
                  value={form.fupUnit}
                  onChange={(event) => update("fupUnit", event.target.value as "MB" | "GB")}
                  className="h-10 border-l border-line bg-soft px-2 text-sm font-semibold text-ink-2 outline-none"
                >
                  <option value="MB">MB</option>
                  <option value="GB">GB</option>
                </select>
              </div>
              {!dataOk && <p className="mt-2 text-xs font-semibold text-red-600">Enter the data amount.</p>}
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="package-allowance">
          <span className="flex items-center gap-1 text-sm font-semibold text-ink-2">
            Starts counting
            <InfoTip label="About when it starts counting">
              <b>At first sign-in:</b> the time starts the first time they connect and keeps running if they sign off.
              <br />
              <b>Only while online:</b> the time runs only while they are online and pauses when they sign off.
              <br />
              Data always counts as they browse.
            </InfoTip>
          </span>
          <MiniChoice
            value={form.countFrom ?? "signin"}
            onChange={(value) => update("countFrom", value)}
            options={[
              ["signin", "At first sign-in"],
              ["usage", "Only while online"],
            ] as const}
            testIdPrefix="count-from"
          />
        </div>
      </Card>

      {/* 4. Speed & devices */}
      <Card
        step={4}
        title="Speed & devices"
        testId="package-speed"
        info={
          <>
            The speed you choose is used for both download and upload.
            <br />
            <b>One:</b> the first phone that logs in keeps the voucher.
            <br />
            <b>One at a time:</b> any device, but only one online; a new device takes over.
            <br />
            <b>Several:</b> up to the number you set, at the same time. You can still change devices per batch when making vouchers.
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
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
          </label>
          <div className="block min-w-0" data-testid="device-mode">
            <FieldLabel>Devices per voucher</FieldLabel>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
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
                    ["first", "One"],
                    ["switch", "One at a time"],
                    ["together", "Several"],
                  ] as const}
                  testIdPrefix="device-mode"
                />
              </div>
              {deviceMode === "together" && (
                <input
                  type="number"
                  min={2}
                  step={1}
                  aria-label="How many at once"
                  data-testid="devices-input"
                  value={devicesText}
                  onChange={(event) => {
                    const text = event.target.value;
                    setDevicesText(text);
                    const amount = Math.floor(Number(text));
                    update("devices", amount >= 2 ? amount : 2);
                  }}
                  onBlur={() => setDevicesText(String(form.devices))}
                  className="h-10 w-20 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* 5. Advanced features */}
      <PackageCapabilities form={form} update={update} actingAgent={actingAgent} step={5} />

      {/* 6. Visibility, with a live preview */}
      <PackageStorefront form={form} update={update} step={6} />

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface/95 p-3 shadow-[0_8px_24px_rgba(26,26,26,0.12)] backdrop-blur">
        <button
          type="submit"
          disabled={!hasValidTargets || priceOverCap}
          className="rounded-full bg-primary px-7 py-2.5 text-sm font-bold text-on-primary transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitLabel}
        </button>
        {onSubmitAndCreateAnother && (
          <button
            type="button"
            onClick={handleSubmitAndCreateAnother}
            disabled={!hasValidTargets || priceOverCap}
            className="rounded-full border border-line-strong bg-surface px-6 py-2.5 text-sm font-bold text-ink transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create &amp; add another
          </button>
        )}
        {blockedReason && <span className="text-xs text-muted">{blockedReason}</span>}
      </div>
    </form>
  );
}
