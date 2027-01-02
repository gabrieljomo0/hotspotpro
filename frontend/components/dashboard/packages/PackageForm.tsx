"use client";

// The full package creation/editing form — used both by "Create Package"
// and by "Edit" on an existing package (the same form, just pre-filled).
// Six short numbered cards: Basics, Where it's sold, Time & data, Speed &
// devices, Advanced features (PackageCapabilities) and Visibility
// (PackageStorefront, with a live preview). Explanations sit behind (i) buttons.
// The parent page passes in an initial value and an onSubmit callback —
// this component doesn't talk to the shared dashboard state directly.

import { useDashboard } from "../context/DashboardContext";
import { sym } from "@/components/dashboard/shared/currency";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Lock, RefreshCw, Smartphone, Users } from "lucide-react";
import Link from "@/components/shared/AppLink";
import { InfoTip } from "../shared/InfoTip";
import { GroupBox, HoverNote, SectionHead } from "./formBits";
import { endsBy, joinDuration, splitDuration, type DurationParts, type ValidityMode, type TimeUnit } from "./duration";

import type {
  PackageInput,
  BusinessLocation,
  AgentProfile,
} from "../shared/types";
import type { RouterInfo } from "../data/dashboard-data";
import { canUse } from "../shared/features";
import { useMe } from "../shared/useMe";
import { PackageCapabilities } from "./PackageCapabilities";
import { PackageStorefront } from "./PackageStorefront";

export const DEFAULT_FORM: PackageInput = {
  name: "",
  description: "",
  durationValue: 1,
  durationUnit: "Days",
  uploadMbps: 10, // STANDARD_MBPS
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
  pppoeEnabled: true,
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

// One section inside a group box: number, title, (i), then its fields.
function Card({
  step,
  title,
  info,
  children,
  testId,
  must = false,
}: {
  step: number;
  title: string;
  info?: ReactNode;
  children: ReactNode;
  testId?: string;
  must?: boolean;
}) {
  return (
    <section data-testid={testId} className="py-4">
      <SectionHead step={step} must={must} title={title} info={info} />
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
        className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

const SPEEDS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100];
const DATA_GB = Array.from({ length: 20 }, (_, i) => i + 1);
/** The standard a new package starts with: 10 Mbps both ways and, when it ends by data, 5 GB. */
const STANDARD_MBPS = 10;
const STANDARD_GB = 5;
/** Speeds to go on at after the data (Mbps). */
const SLOW_SPEEDS = [0.25, 0.5, 1, 2, 3, 5];
/** What is typed in the price box: digits and one dot. */
const priceText = (raw: string) => {
  const [whole, ...rest] = raw.replace(/[^0-9.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
};
const smallSelect = "h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus";
const smallNumber = "h-9 w-20 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus";

// One line of a section: a fixed-width label, then its controls.
function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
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
  onApply,
  onSaveTemplate,
  routers,
  businessLocations,
  actingAgent,
  agents = [],
}: {
  initialValues?: Partial<PackageInput>;
  submitLabel: string;
  onSubmit: (input: PackageInput) => void;
  onSubmitAndCreateAnother?: (input: PackageInput) => void;
  /** Edit pages: save the changes now and stay on the page. */
  onApply?: (input: PackageInput) => void;
  /** Create pages: also keep these settings as a template (forAgents: agents see it too). */
  onSaveTemplate?: (input: PackageInput, forAgents: boolean) => void;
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
      ...initialValues,
      // A template carries no routers: tick the site's routers like a blank form does.
      routerIps: initialValues?.routerIps?.length ? initialValues.routerIps : siteRouters.length > 0 ? siteRouters : routers[0] ? [routers[0].ip] : [],
      ...(actingAgent ? { routerIps: agentRouterIp ? [agentRouterIp] : [] } : {}),
      // Older prices were saved with their symbol; the box shows it already.
      ...(initialValues?.price ? { price: priceText(initialValues.price) } : {}),
    };
    // "Days and data" with no data amount works exactly like time only: show it that way.
    merged.limitBy = endsBy(merged);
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

  // After the data: stop, or go on slowly until the time ends (New features → Slow down after the data).
  const me = useMe();
  const slowSpeed = form.slowAfterMbps ?? 0;
  const slowRow = form.limitBy === "both" && (canUse(me, "slow-down") || slowSpeed > 0);
  const slowTooFast = slowRow && slowSpeed > 0 && form.downloadMbps > 0 && slowSpeed >= form.downloadMbps;

  // Speed: one choice, the same for download and upload.
  const sameSpeed = form.downloadMbps === form.uploadMbps;
  const presetSpeed = sameSpeed && (form.downloadMbps === 0 || SPEEDS.includes(form.downloadMbps));
  const [speedCustom, setSpeedCustom] = useState(() => !presetSpeed);
  const speedSelectValue = speedCustom || !presetSpeed ? "custom" : String(form.downloadMbps);

  // Data: 1-20 GB from the list, or a custom amount.
  const presetData = form.fupValue !== null && form.fupUnit === "GB" && DATA_GB.includes(form.fupValue);
  const [dataCustom, setDataCustom] = useState(() => form.fupValue !== null && !presetData);
  const dataSelectValue = dataCustom || (form.fupValue !== null && !presetData) ? "custom" : form.fupValue === null ? "" : String(form.fupValue);

  const deviceMode = form.devices > 1 ? "together" : form.deviceMode === "switch" ? "switch" : "first";
  const [devicesText, setDevicesText] = useState(() => String(form.devices ?? 1));
  // Keep the box in step when the form is reset (e.g. "create another").
  useEffect(() => {
    if (devicesText !== "" && Number(devicesText) !== form.devices) setDevicesText(String(form.devices));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.devices]);
  const editing = Boolean((initialValues as { id?: string } | undefined)?.id);
  const [selectedSiteId, setSelectedSiteId] = useState(
    initialValues?.applySiteId ?? (editing ? "" : businessLocations[0]?.id) ?? "",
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

  // "" = routers that are not on a site.
  const onSite = (r: RouterInfo, siteId: string) => (r.siteId ?? "") === siteId;
  const siteRouters = routers.filter((r) => onSite(r, selectedSiteId));
  const looseRouters = routers.some((r) => onSite(r, ""));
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
    const newSiteRouterIps = routers.filter((r) => onSite(r, siteId)).map((r) => r.ip);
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
    if (!actingAgent || actingAgent.maxResaleMarkupPercent == null) return false;
    if (input.agentPrice.trim() === "") return false;
    const basePrice = Number(input.price.replace(/[^0-9.]/g, "")) || 0;
    const capAmount = basePrice * (1 + actingAgent.maxResaleMarkupPercent / 100);
    const entered = Number(input.agentPrice);
    return !Number.isNaN(entered) && entered > capAmount;
  }

  // Vouchers find their package by its name, so two packages never share one.
  const { packages: allPackages, deletedPackages } = useDashboard();
  const ownId = (initialValues as { id?: string } | undefined)?.id;
  const nameTaken = allPackages.some((p) => p.id !== ownId && p.name.trim().toLowerCase() === form.name.trim().toLowerCase());
  // A deleted one can still be restored, and its vouchers go by its name.
  const nameInTrash = !nameTaken && deletedPackages.some((d) => !d.orphan && d.pkg.id !== ownId && d.pkg.name.trim().toLowerCase() === form.name.trim().toLowerCase());
  const priceOk = form.freeTrial || Number(form.price) > 0;
  // The login page gives one free trial on a router.
  const otherTrial = form.freeTrial && form.status === "Active"
    ? allPackages.find((p) => p.id !== ownId && p.freeTrial && p.status === "Active" && (p.applyToAllSites || applyScope === "all" || p.routerIps.some((ip) => form.routerIps.includes(ip))))
    : undefined;
  const hasValidTargets = form.name.trim() !== "" && priceOk && !otherTrial && form.routerIps.length > 0 && validityOk && dataOk && !slowTooFast && !nameTaken && !nameInTrash;
  const priceOverCap = isAgentPriceOverCap(form);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0 || !hasValidTargets) return;
    if (isAgentPriceOverCap(finalInput)) return;
    keepTemplate(finalInput);
    onSubmit(finalInput);
  }

  const [appliedAt, setAppliedAt] = useState<number | null>(null);
  const [asTemplate, setAsTemplate] = useState(false);
  const [templateForAgents, setTemplateForAgents] = useState(true);
  function keepTemplate(input: PackageInput) {
    if (asTemplate && onSaveTemplate) onSaveTemplate(input, !actingAgent && templateForAgents);
  }
  function handleApply() {
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0 || !hasValidTargets) return;
    if (isAgentPriceOverCap(finalInput)) return;
    onApply?.(finalInput);
    setAppliedAt(Date.now());
  }

  function handleSubmitAndCreateAnother(event: FormEvent) {
    event.preventDefault();
    const finalInput = resolveScopedInput();
    if (finalInput.routerIps.length === 0 || !hasValidTargets) return;
    if (isAgentPriceOverCap(finalInput)) return;
    keepTemplate(finalInput);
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
    setSpeedCustom(false);
    setDataCustom(false);
  }

  const routerName = (ip: string) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip;
  // The chosen site's routers (every router when there are no sites).
  // Ticked routers of another site stay in view, so nothing is sold somewhere you cannot see.
  const routerList = businessLocations.length > 0 ? routers.filter((r) => onSite(r, selectedSiteId) || form.routerIps.includes(r.ip)) : routers;
  const blockedReason = nameTaken
    ? "Another package has this name. Choose a different one."
    : nameInTrash
    ? "A deleted package in the Trash has this name. Restore it, delete it for good, or choose another name."
    : form.name.trim() !== "" && !priceOk
    ? "Enter a price above 0, or turn on Free trial."
    : otherTrial
    ? `"${otherTrial.name}" is already the free trial there. Turn that one off first.`
    : !validityOk
    ? "Set how long it lasts first."
    : !dataOk
      ? "Enter the data amount first."
      : form.routerIps.length === 0
        ? !actingAgent && routers.length === 0
          ? "Add a router first."
          : "Choose at least one router first."
        : "";
  const showPush = !actingAgent && !form.applyToAllAgents && pushableAgents.length > 0;

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pb-2">
      <GroupBox must testId="group-must">
      {/* 1. Basics */}
      <Card step={1} title="Basics" must testId="package-basics">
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
                inputMode="decimal"
                onChange={(event) => update("price", priceText(event.target.value))}
                placeholder="e.g. 5"
                className="h-10 w-full bg-surface px-3 text-sm outline-none disabled:text-faint"
              />
            </div>
          </label>
          <div className="block">
            <FieldLabel info="One free trial per router. Turning this on sets the price to 0, and the package can make 5 vouchers in total.">Free trial</FieldLabel>
            <div className="flex h-10 items-center">
              <Switch
                label="Free trial"
                checked={form.freeTrial}
                onChange={() => {
                  const next = !form.freeTrial;
                  update("freeTrial", next);
                  update("price", next ? "0" : "");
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
        title="Where it's sold" must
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
            </div>

            {applyScope === "router" && (
              <div data-testid="site-row" className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink-2">Site</span>
                {businessLocations.length > 0 ? (
                  <select
                    aria-label="Site"
                    data-testid="site-select"
                    value={selectedSiteId}
                    onChange={(event) => handleSiteChange(event.target.value)}
                    className="h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus"
                  >
                    {businessLocations.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name}
                      </option>
                    ))}
                    {(looseRouters || selectedSiteId === "") && <option value="">Routers not on a site</option>}
                  </select>
                ) : (
                  <span className="text-sm text-muted">No sites yet; all routers are listed.</span>
                )}
              </div>
            )}

            {applyScope === "all" ? (
              <p data-testid="universal-note" className="text-sm text-muted">
                Works on every router. Pick the router when you make vouchers.
              </p>
            ) : routers.length === 0 ? (
              <p data-testid="no-routers" className="rounded-xl border border-dashed border-red-300 p-3 text-sm text-red-700">
                You have no routers yet, so this package can&apos;t be saved.{" "}
                <Link href="/dashboards/configuration/routers" className="font-bold underline">
                  Add a router first
                </Link>
                .
              </p>
            ) : routerList.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-3 text-sm text-faint">No routers on this site yet. Choose another site.</p>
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
                      {router.vendor === "Cloud" && <span className="ml-1 text-[10px] font-bold uppercase opacity-70">virtual gateway</span>}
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
                  label="Lock to router"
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
        must
        testId="package-time-data"
        info={
          <>
            <b>Time:</b> the package ends after the days or hours you set. No data limit.
            <br />
            <b>Data:</b> the package ends when the data is used up. No time limit.
            <br />
            <b>Time + data:</b> it ends when either one runs out{slowRow ? ", or goes on slowly after the data until the time ends" : ""}.
            <br />
            <b>Starts counting:</b> at first sign-in the time keeps running after they sign off; only while online it pauses. Data always counts as they browse.
          </>
        }
      >
        <div className="space-y-3">
          <Row label="Ends by">
            <MiniChoice
              value={form.limitBy ?? "days"}
              onChange={(value) => {
                // Data needs an amount: start from the standard 5 GB, which can be changed.
                if (value !== "days" && form.fupValue === null) setForm((current) => ({ ...current, limitBy: value, fupValue: STANDARD_GB, fupUnit: "GB" }));
                else update("limitBy", value);
              }}
              options={[
                ["days", "Time"],
                ["data", "Data"],
                ["both", "Time + data"],
              ] as const}
              testIdPrefix="uses"
            />
          </Row>

          {!usesTime && (
            <Row label="How long" testId="time-unlimited">
              <span className="text-sm font-semibold text-ink">Unlimited time</span>
            </Row>
          )}
          {usesTime && (
            <Row label="How long" testId="time-fields">
              <select
                aria-label="How long"
                data-testid="validity-mode"
                value={validity.mode}
                onChange={(event) => setMode(event.target.value as ValidityMode)}
                className={smallSelect}
              >
                <option value="days">Days</option>
                <option value="time">Hours or minutes</option>
                <option value="both">Days + hours</option>
              </select>
              {validity.mode !== "time" && (
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="number"
                    min={validity.mode === "days" ? 1 : 0}
                    aria-label="Days"
                    data-testid="validity-days-input"
                    value={validity.days}
                    onChange={(event) => changeValidity({ days: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                    className={smallNumber}
                  />
                  <span className="text-sm text-muted">{validity.days === 1 ? "day" : "days"}</span>
                </span>
              )}
              {validity.mode !== "days" && (
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    aria-label="Time"
                    data-testid="validity-time-input"
                    value={validity.time}
                    onChange={(event) => changeValidity({ time: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                    className={smallNumber}
                  />
                  <select
                    aria-label="Time unit"
                    data-testid="validity-time-unit"
                    value={validity.timeUnit}
                    onChange={(event) => changeValidity({ timeUnit: event.target.value as TimeUnit })}
                    className={smallSelect}
                  >
                    <option value="Hours">hours</option>
                    <option value="Minutes">minutes</option>
                  </select>
                </span>
              )}
              {!validityOk && <span className="text-xs font-semibold text-red-600">Enter how long it lasts.</span>}
            </Row>
          )}

          {!usesData && (
            <Row label="How much data" testId="data-unlimited">
              <span className="text-sm font-semibold text-ink">Unlimited data</span>
            </Row>
          )}
          {usesData && (
            <Row label="How much data" testId="data-policy">
              <select
                aria-label="Data amount"
                data-testid="data-select"
                value={dataSelectValue}
                onChange={(event) => {
                  const v = event.target.value;
                  if (v === "custom") {
                    setDataCustom(true);
                  } else if (v === "") {
                    setDataCustom(false);
                    update("fupValue", null);
                  } else {
                    setDataCustom(false);
                    setForm((current) => ({ ...current, fupValue: Number(v), fupUnit: "GB" }));
                  }
                }}
                className={smallSelect}
              >
                <option value="">Choose…</option>
                {DATA_GB.map((gb) => (
                  <option key={gb} value={String(gb)}>
                    {gb} GB{gb === STANDARD_GB ? " (standard)" : ""}
                  </option>
                ))}
                <option value="custom">Custom amount…</option>
              </select>
              {dataSelectValue === "custom" && (
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    aria-label="Custom data amount"
                    data-testid="data-cap-input"
                    value={form.fupValue ?? ""}
                    onChange={(event) => {
                      const text = event.target.value;
                      const amount = Number(text);
                      update("fupValue", text === "" || !(amount > 0) ? null : amount);
                    }}
                    placeholder="e.g. 25"
                    className={smallNumber}
                  />
                  <select
                    aria-label="Data unit"
                    data-testid="data-cap-unit"
                    value={form.fupUnit}
                    onChange={(event) => update("fupUnit", event.target.value as "MB" | "GB")}
                    className={smallSelect}
                  >
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </span>
              )}
              {!dataOk && <span className="text-xs font-semibold text-red-600">Choose the data amount.</span>}
            </Row>
          )}

          {slowRow && (
            <Row label="When data is used up" testId="data-end">
              <MiniChoice
                value={slowSpeed > 0 ? "slow" : "stop"}
                onChange={(value) => update("slowAfterMbps", value === "slow" ? slowSpeed || 1 : 0)}
                options={[
                  ["stop", "Stop"],
                  ["slow", "Slow down"],
                ] as const}
                testIdPrefix="data-end"
              />
              {slowSpeed > 0 && (
                <select
                  aria-label="Slow speed"
                  data-testid="slow-speed"
                  value={String(slowSpeed)}
                  onChange={(event) => update("slowAfterMbps", Number(event.target.value))}
                  className={smallSelect}
                >
                  {[...new Set([...SLOW_SPEEDS, slowSpeed])].sort((a, b) => a - b).map((n) => (
                    <option key={n} value={String(n)}>{n < 1 ? `${n * 1000} Kbps` : `${n} Mbps`}</option>
                  ))}
                </select>
              )}
              {slowTooFast && <span className="text-xs font-semibold text-red-600">Choose less than the package&apos;s own speed.</span>}
            </Row>
          )}

          {usesTime && (
            <Row label="Starts counting" testId="package-allowance">
              <MiniChoice
                value={form.countFrom ?? "signin"}
                onChange={(value) => update("countFrom", value)}
                options={[
                  ["signin", "At first sign-in"],
                  ["usage", "Only while online"],
                ] as const}
                testIdPrefix="count-from"
              />
            </Row>
          )}
        </div>
      </Card>

      {/* 4. Speed & devices */}
      <Card
        step={4}
        title="Speed & devices"
        must
        testId="package-speed"
        info="The speed you choose is used for both download and upload. Choose Custom to type your own, or different download and upload speeds. Point at a device option to see what it does; you can still change devices per batch when making vouchers."
      >
        <div className="space-y-3">
          <Row label="Speed" testId="speed-field">
            <select
              data-testid="speed-select"
              aria-label="Speed"
              value={speedSelectValue}
              onChange={(event) => {
                const v = event.target.value;
                if (v === "custom") {
                  setSpeedCustom(true);
                  return;
                }
                setSpeedCustom(false);
                const n = Number(v);
                setForm((current) => ({ ...current, downloadMbps: n, uploadMbps: n }));
              }}
              className={smallSelect}
            >
              {SPEEDS.map((n) => (
                <option key={n} value={String(n)}>
                  {n} Mbps{n === STANDARD_MBPS ? " (standard)" : ""}
                </option>
              ))}
              <option value="0">No limit</option>
              <option value="custom">Custom…</option>
            </select>
            {speedSelectValue === "custom" ? (
              <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="speed-custom">
                <ArrowDown size={14} className="text-muted" />
                <input
                  type="number"
                  min={0}
                  step="any"
                  aria-label="Download speed"
                  data-testid="download-input"
                  value={form.downloadMbps || ""}
                  onChange={(event) => update("downloadMbps", Math.max(0, Number(event.target.value) || 0))}
                  placeholder="Down"
                  className={smallNumber}
                />
                <ArrowUp size={14} className="text-muted" />
                <input
                  type="number"
                  min={0}
                  step="any"
                  aria-label="Upload speed"
                  data-testid="upload-input"
                  value={form.uploadMbps || ""}
                  onChange={(event) => update("uploadMbps", Math.max(0, Number(event.target.value) || 0))}
                  placeholder="Up"
                  className={smallNumber}
                />
                <span className="text-sm text-muted">Mbps</span>
              </span>
            ) : null}
            <span data-testid="speed-note" className="inline-flex flex-wrap gap-1.5 text-[11px] font-bold text-ink-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5">
                <ArrowDown size={11} />
                {form.downloadMbps > 0 ? `${form.downloadMbps} Mbps` : "No limit"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5">
                <ArrowUp size={11} />
                {form.uploadMbps > 0 ? `${form.uploadMbps} Mbps` : "No limit"}
              </span>
            </span>
          </Row>

          <Row label="Devices per voucher" testId="device-mode">
            <div role="radiogroup" className="flex flex-wrap gap-2">
              {(
                [
                  ["first", "One", "Only the first phone that logs in can use this voucher.", Smartphone],
                  ["switch", "Swap", "One device at a time. While it is online nobody else can use it. When it goes offline another device can take it, and the first device must then use a new voucher.", RefreshCw],
                  ["together", "Several", "Several devices online at the same time, up to the number you set.", Users],
                ] as const
              ).map(([mode, title, note, Icon]) => {
                const on = deviceMode === mode;
                return (
                  <HoverNote key={mode} note={note}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`${title}: ${note}`}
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
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
                        on ? "border-focus bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"
                      }`}
                    >
                      <Icon size={15} />
                      {title}
                    </button>
                  </HoverNote>
                );
              })}
            </div>
            {deviceMode === "together" && (
              <span className="inline-flex items-center gap-1.5">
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
                  className={smallNumber}
                />
                <span className="text-sm text-muted">at once</span>
              </span>
            )}
          </Row>
        </div>
      </Card>

      </GroupBox>

      <GroupBox must={false} testId="group-optional">
      {/* 5. Advanced features */}
      <PackageCapabilities form={form} update={update} actingAgent={actingAgent} step={5} />

      {/* 6. Visibility, with a live preview */}
      <PackageStorefront form={form} update={update} step={6} />

      </GroupBox>

      {onSaveTemplate && (
        <div data-testid="save-template" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-dashed border-line-strong bg-surface px-4 py-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
            <input
              type="checkbox"
              data-testid="save-as-template"
              checked={asTemplate}
              onChange={(event) => setAsTemplate(event.target.checked)}
              className="h-4 w-4 accent-[#16a34a]"
            />
            Also save as a template
            <InfoTip label="About templates">
              Keeps these settings in Quick templates so next time you can start from them instead of filling the form again. Routers are chosen each time you use it.
            </InfoTip>
          </label>
          {asTemplate && !actingAgent && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                data-testid="template-agents"
                checked={templateForAgents}
                onChange={(event) => setTemplateForAgents(event.target.checked)}
                className="h-4 w-4 accent-[#16a34a]"
              />
              Agents can use this template too
            </label>
          )}
        </div>
      )}

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface/95 p-3 shadow-[0_8px_24px_rgba(26,26,26,0.12)] backdrop-blur">
        <button
          type="submit"
          disabled={!hasValidTargets || priceOverCap}
          className="rounded-full bg-primary px-7 py-2.5 text-sm font-bold text-on-primary transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitLabel}
        </button>
        {onApply && (
          <button
            type="button"
            data-testid="apply-now"
            onClick={handleApply}
            disabled={!hasValidTargets || priceOverCap}
            className="rounded-full border border-line-strong bg-surface px-6 py-2.5 text-sm font-bold text-ink transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply now
          </button>
        )}
        {onApply && appliedAt && (
          <span data-testid="applied-note" className="text-xs font-semibold text-[#16a34a]">
            ✓ Applied. Routers pick it up on their next check-in.
          </span>
        )}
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
