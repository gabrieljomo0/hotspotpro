"use client";
import { codeDefaults } from "./codeDefaults";

// The popup for generating a new batch of vouchers: package, batch
// reference, code format/length/prefix, quantity, and a giveaway toggle.
// If the selected package's agent has wallet-funding turned on, this
// shows a hint about the balance capping how many they can generate.
//
// Presets: pick a saved one at the top to instantly fill the form, or
// flip "Save these settings as a preset" to store this exact setup for
// next time — both happen right here, in one submit, no extra screen.
// Pushing a freshly-created batch to agents lives on the batch page
// itself (any time after creation), not in this form.

import { sym, localizeAmountString } from "@/components/dashboard/shared/currency";
import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { X, Sparkles, Wallet, Building2, Plus } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import type { VoucherCodeFormat, VoucherCountFrom, VoucherLimitBy } from "../shared/types";
import {
  CustomLimitsFields,
  DEFAULT_CUSTOM,
  PackageLimitsSummary,
  VoucherSourceToggle,
  customPackageInput,
  customPriceOk,
  capFreeQuantity,
  isFreePackage,
  FREE_VOUCHER_MAX,
  freeTrialRemaining,
  findCustomPackage,
  type CustomLimits,
  type VoucherSourceMode,
} from "./VoucherSource";
import { loginMethodForRouterIps } from "./voucherLoginFromPortal";
import {
  VOUCHER_BATCH_DEFAULT,
  VOUCHER_BATCH_MAX,
  parseVoucherQuantityInput,
  resolveVoucherQuantity,
} from "./voucherQuantity";
import { defaultRouterIpsForPackage, pickableRoutersForPackage, lockedRoutersFor } from "./voucherRouterScope";

export function GenerateVouchersModal({
  open,
  onClose,
  onGenerated,
  initialPresetId,
  actingAgentId,
  appendToBatchId,
  initialPackageName,
  initialRouterIps,
}: {
  open: boolean;
  onClose: () => void;
  onGenerated: (batchId: string) => void;
  // The agent portal passes its own agent so the batch, wallet and any
  // saved preset are attributed to them, not to whoever the admin
  // dashboard currently has selected. Omitted = the current agent.
  actingAgentId?: string;
  // When set, the form pre-fills from this preset the moment the modal
  // opens — used by the Presets page's "Generate" button.
  initialPresetId?: string;
  /** Add codes into this existing batch (Create More Vouchers). */
  appendToBatchId?: string;
  initialPackageName?: string;
  initialRouterIps?: string[];
}) {
  const {
    packages: allPackages,
    generateVoucherBatch,
    currentAgent: contextAgent,
    getMaxAffordableVouchers,
    routers,
    businessLocations,
    agents,
    voucherPresets,
    saveVoucherPreset,
    getCaptivePortalConfig,
    hotspotPolicySettings,
    addPackage,
    vouchers,
  } = useDashboard();

  const currentAgent =
    (actingAgentId ? agents.find((a) => a.id === actingAgentId) : undefined) ?? contextAgent;

  // Admin generates from Active packages (Disabled stay off the picker). Agents
  // only get packages on their router, all-site packages, or ones pushed to them.
  const packages = currentAgent.isDefault
    ? allPackages.filter((p) => p.status === "Active" || p.status === "Hidden")
    : allPackages.filter(
        (p) =>
          p.status === "Active" &&
          (p.applyToAllSites ||
            (currentAgent.routerIp !== null && p.routerIps.includes(currentAgent.routerIp)) ||
            p.pushedToAgentIds.includes(currentAgent.id)),
      );

  const isLockedToDefaultPackage =
    currentAgent.dashboardMode === "voucherCreator" && !!currentAgent.defaultPackageName;
  const lockPackageToBatch = !!appendToBatchId && !!initialPackageName;
  // Package = limits from an existing package. Custom = the owner sets them here (owner only, new batches).
  const canCustom = currentAgent.isDefault && !appendToBatchId && !isLockedToDefaultPackage;
  const [source, setSource] = useState<VoucherSourceMode>("package");
  const [custom, setCustom] = useState<CustomLimits>(DEFAULT_CUSTOM);
  const [packageName, setPackageName] = useState(
    initialPackageName ||
      (isLockedToDefaultPackage ? currentAgent.defaultPackageName! : packages[0]?.name ?? ""),
  );
  const [reference, setReference] = useState("");
  const [limitBy, setLimitBy] = useState<VoucherLimitBy>("both");
  const [countFrom, setCountFrom] = useState<VoucherCountFrom>("signin");
  // Starting length, characters and prefix come from the main hotspot settings.
  const startCodes = codeDefaults(hotspotPolicySettings);
  const [codeFormat, setCodeFormat] = useState<VoucherCodeFormat>(startCodes.codeFormat);
  const [codeLength, setCodeLength] = useState(startCodes.codeLength);
  const [quantity, setQuantity] = useState<number | "">(VOUCHER_BATCH_DEFAULT);
  const [prefix, setPrefix] = useState(startCodes.prefix);
  const [note, setNote] = useState("");
  const [isGiveaway, setIsGiveaway] = useState(false);
  const [routerIps, setRouterIps] = useState<string[]>(
    initialRouterIps?.length
      ? initialRouterIps
      : defaultRouterIpsForPackage(packages[0], routers),
  );
  const [routersTouchedManually, setRoutersTouchedManually] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [saveAsPreset, setSaveAsPreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    if (!presetId) return;
    const preset = voucherPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setPackageName(preset.packageName);
    setQuantity(preset.quantity);
    setCodeFormat(preset.codeFormat);
    setCodeLength(preset.codeLength);
    setPrefix(preset.prefix);
    setLimitBy(preset.limitBy ?? "both");
    setCountFrom(preset.countFrom ?? "signin");
    setIsGiveaway(preset.isGiveaway);
    if (preset.routerIps.length > 0) {
      setRouterIps(preset.routerIps);
      setRoutersTouchedManually(true);
    }
  }

  useEffect(() => {
    if (open && initialPresetId) {
      applyPreset(initialPresetId);
    }
    // Only re-run when the modal opens or the requested preset changes —
    // not on every keystroke inside the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPresetId]);

  const selectedPackage = source === "custom" ? undefined : packages.find((p) => p.name === packageName);
  const customReady = custom.limitBy === "days" || (custom.dataValue ?? 0) > 0;
  const sourceReady = source === "custom" ? customPriceOk(custom) && (customReady) : !!packageName;
  const freeCap = source === "custom" ? custom.free : isFreePackage(selectedPackage);
  const trialLeft = source === "custom" ? null : freeTrialRemaining(selectedPackage, vouchers);
  const batchQty = capFreeQuantity(resolveVoucherQuantity(quantity), freeCap);
  const selectedPackageSite = selectedPackage?.applySiteId
    ? businessLocations.find((s) => s.id === selectedPackage.applySiteId)
    : null;

  const pickable = pickableRoutersForPackage(selectedPackage, routers);
  const lockedRouters = lockedRoutersFor(selectedPackage, routers);
  const sites = businessLocations.map((site) => ({
    site,
    siteRouters: pickable.filter((r) => r.siteId === site.id),
  }));
  const unassignedRouters = pickable.filter((r) => !businessLocations.some((s) => s.id === r.siteId));

  function handlePackageChange(name: string) {
    setPackageName(name);
    const pkg = packages.find((p) => p.name === name);
    const locked = lockedRoutersFor(pkg, routers);
    if (locked.length > 0) {
      setRoutersTouchedManually(false);
      setRouterIps(locked.map((r) => r.ip));
      return;
    }
    if (routersTouchedManually) return;
    setRouterIps(defaultRouterIpsForPackage(pkg, routers));
  }

  function toggleRouter(ip: string) {
    setRoutersTouchedManually(true);
    setRouterIps((current) =>
      current.includes(ip) ? current.filter((r) => r !== ip) : [...current, ip],
    );
  }

  function toggleSite(siteRouterIps: string[]) {
    setRoutersTouchedManually(true);
    const allSelected = siteRouterIps.every((ip) => routerIps.includes(ip));
    setRouterIps((current) =>
      allSelected
        ? current.filter((ip) => !siteRouterIps.includes(ip))
        : [...new Set([...current, ...siteRouterIps])],
    );
  }

  if (!open) return null;

  const maxAffordable = packageName
    ? getMaxAffordableVouchers(currentAgent.id, packageName)
    : null;

  // An agent belongs to ONE router, assigned by admin — so an agent never
  // picks a router/site or any of the batch details. They choose a package
  // and a quantity; everything else is fixed for them.
  const isAgentMode = !currentAgent.isDefault;
  const effectiveRouterIps = isAgentMode
    ? currentAgent.routerIp
      ? [currentAgent.routerIp]
      : []
    : routerIps;
  const agentRouterName = isAgentMode
    ? routers.find((r) => r.ip === currentAgent.routerIp)?.name.split(" (")[0] ?? null
    : null;

  const portalLogin = loginMethodForRouterIps(effectiveRouterIps, getCaptivePortalConfig);
  const loginMethod = portalLogin.ok ? portalLogin.loginMethod : "code";

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!sourceReady || effectiveRouterIps.length === 0) return;
    if (!portalLogin.ok) {
      return;
    }

    // Custom: reuse the hidden package with these exact limits, or make it now.
    let batchPackage = selectedPackage;
    if (source === "custom") {
      batchPackage = findCustomPackage(allPackages, custom) ?? addPackage(customPackageInput(custom, effectiveRouterIps)) ?? undefined;
      if (!batchPackage) return;
    }
    const batchPackageName = batchPackage?.name ?? packageName;

    const batch = generateVoucherBatch({
      packageName: batchPackageName,
      packageOverride: batchPackage,
      reference,
      quantity: batchQty,
      codeFormat,
      codeLength,
      prefix: prefix.slice(0, 1),
      note,
      isGiveaway,
      routerIps: effectiveRouterIps,
      assignedAgentIds: [],
      loginMethod,
      limitBy: source === "custom" ? custom.limitBy : selectedPackage?.limitBy ?? limitBy,
      countFrom: source === "custom" ? custom.countFrom : selectedPackage?.countFrom ?? countFrom,
      ...(source === "custom" ? { devices: custom.devices } : {}),
      actingAgentId: currentAgent.id,
      appendToBatchId,
    });

    if (!batch) return;

    if (saveAsPreset && presetName.trim()) {
      saveVoucherPreset({
        name: presetName.trim(),
        packageName: batchPackageName,
        quantity: batchQty,
        codeFormat,
        codeLength,
        prefix,
        loginMethod,
        limitBy,
        countFrom,
        isGiveaway,
        routerIps: effectiveRouterIps,
      }, currentAgent.id);
    }

    setReference("");
    setNote("");
    setPrefix("");
    setIsGiveaway(false);
    setSaveAsPreset(false);
    setPresetName("");
    onGenerated(batch.id);
  }

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0"
        onClick={onClose}
      />

      <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-surface shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-line-soft bg-surface px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                {appendToBatchId ? "Add More Vouchers" : "Generate Vouchers"}
              </h2>
              <p className="text-xs text-muted">
                {appendToBatchId
                  ? "New codes are added to this same batch."
                  : isAgentMode
                    ? "Pick a package and how many vouchers you need."
                    : "Create the batch here. You'll choose a print design next."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-6">
          {canCustom && <VoucherSourceToggle mode={source} onMode={setSource} />}

          {source === "custom" ? (
            <CustomLimitsFields
            value={custom}
            onChange={(next) => {
              setCustom(next);
              if (next.free) setQuantity((q) => capFreeQuantity(resolveVoucherQuantity(q), true));
            }}
          />
          ) : (
          <label className="block">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink-2">
                Package <span className="text-red-500">*</span>
              </span>
              {!isLockedToDefaultPackage &&
                (currentAgent.isDefault || currentAgent.permissions["packages.create"] === "Allowed") && (
                <Link
                  href={currentAgent.isDefault ? "/dashboards/packages/create" : `/agent-portal/${currentAgent.id}/packages/create`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline"
                >
                  <Plus size={12} />
                  Create Package
                </Link>
              )}
            </div>
            {packages.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-sm">
                <p className="font-semibold text-amber-800">
                  {currentAgent.isDefault ? "No packages yet." : "No packages available to you yet."}
                </p>
                <p className="mt-1 text-xs text-amber-700">
                  {currentAgent.isDefault || currentAgent.permissions["packages.create"] === "Allowed"
                    ? "Create one using the link above — its site/router will auto-fill here after."
                    : "Ask admin to push a package to you — you'll be able to generate from it straight away."}
                </p>
              </div>
            ) : isLockedToDefaultPackage || lockPackageToBatch ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-emerald-300 bg-surface px-4 py-3">
                <span className="text-sm font-bold text-emerald-800">{packageName}</span>
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  {lockPackageToBatch ? "This batch's package" : "Your default package"}
                </span>
              </div>
            ) : (
              <>
                <select
                  required
                  value={packageName}
                  onChange={(event) => handlePackageChange(event.target.value)}
                  className="h-11 w-full rounded-xl border-2 border-emerald-300 bg-surface px-3 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="" disabled>
                    Select an option
                  </option>
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.name}>
                      {pkg.name} · {localizeAmountString(pkg.price)}
                    </option>
                  ))}
                </select>
                <PackageLimitsSummary pkg={selectedPackage} />
                {selectedPackage && (
                  <p className="mt-1 text-xs text-emerald-700">
                    Router{selectedPackage.routerIps.length === 1 ? "" : "s"} auto-filled below
                    {selectedPackageSite ? ` (${selectedPackageSite.name})` : selectedPackage.applyToAllSites ? " (all sites)" : ""}.
                  </p>
                )}
                {currentAgent.requiresWalletFunding && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                    <Wallet size={13} />
                    {maxAffordable !== null
                      ? `Your wallet (${sym()} ${currentAgent.walletBalance.toLocaleString()}) covers up to ${maxAffordable} of this voucher.`
                      : "Your wallet balance limits how many vouchers you can generate."}
                  </p>
                )}
              </>
            )}
          </label>
          )}

          <div className={`grid gap-4 ${isAgentMode ? "" : "sm:grid-cols-3"}`} data-testid="batch-basics">
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Quantity <span className="text-red-500">*</span>
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={trialLeft !== null ? Math.max(1, trialLeft) : freeCap ? FREE_VOUCHER_MAX : VOUCHER_BATCH_MAX}
                value={quantity === "" ? "" : capFreeQuantity(quantity, freeCap)}
                onChange={(event) => setQuantity(parseVoucherQuantityInput(event.target.value))}
                onBlur={() => {
                  if (quantity === "") setQuantity(capFreeQuantity(VOUCHER_BATCH_DEFAULT, freeCap));
                  else setQuantity(capFreeQuantity(resolveVoucherQuantity(quantity), freeCap));
                }}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
              <span className="mt-1 block text-xs text-faint">
                {trialLeft !== null
                  ? `Free trial: ${trialLeft} of 5 vouchers left for this package.`
                  : freeCap
                  ? `Free vouchers: up to ${FREE_VOUCHER_MAX} at a time.`
                  : isAgentMode && agentRouterName
                  ? `Created for your router: ${agentRouterName}. Default ${VOUCHER_BATCH_DEFAULT}, up to ${VOUCHER_BATCH_MAX}.`
                  : `Default ${VOUCHER_BATCH_DEFAULT} if empty. Up to ${VOUCHER_BATCH_MAX} per batch.`}
              </span>
            </label>
            {!isAgentMode && (
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Code Length <span className="text-red-500">*</span>
              </span>
              <select
                value={codeLength}
                onChange={(event) => setCodeLength(Number(event.target.value))}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                {[4, 5, 6, 7, 8].map((len) => (
                  <option key={len} value={len}>
                    {len} characters
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-faint">
                Longer codes are harder to guess.
              </span>
            </label>
            )}
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Code Format <span className="text-red-500">*</span>
              </span>
              <select
                value={codeFormat}
                onChange={(event) =>
                  setCodeFormat(event.target.value as VoucherCodeFormat)
                }
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                <option value="lowercase">Lowercase (a-z, 0-9)</option>
                <option value="letters-lower">Small letters only (a-z)</option>
                <option value="uppercase">Uppercase (A-Z, 0-9)</option>
                <option value="letters-upper">Capital letters only (A-Z)</option>
                <option value="mixed">Mixed Case (a-zA-Z, 0-9)</option>
                <option value="numeric">Numeric only (0-9)</option>
              </select>
            </label>
          </div>

          {!isAgentMode && (
          <label className="flex items-center justify-between rounded-xl border border-line-soft bg-surface px-4 py-3">
            <div>
              <span className="text-sm font-semibold text-ink-2">
                Mark as Giveaway
              </span>
              <p className="text-xs text-faint">
                Giveaway vouchers are excluded from revenue.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsGiveaway((current) => !current)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                isGiveaway ? "bg-emerald-500" : "bg-line"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                  isGiveaway ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </label>
          )}

          {!isAgentMode && (
            <>
          <div className="block">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-ink-2">
                Site &amp; Routers <span className="text-red-500">*</span>
              </span>
              {agents.length > 1 && (
                <div className="flex gap-3 text-xs font-semibold text-ink">
                  <button type="button" onClick={() => setRouterIps(pickable.map((r) => r.ip))} className="hover:underline">
                    Select all
                  </button>
                </div>
              )}
            </div>

            {lockedRouters.length > 0 ? (
              <div data-testid="router-locked" className="rounded-xl border border-line bg-surface p-2.5 text-xs text-ink-2">
                Locked by the package:{" "}
                <span className="font-semibold text-ink">{lockedRouters.map((r) => r.name.split(" (")[0]).join(", ")}</span>
              </div>
            ) : agents.length <= 1 ? (
              <div className="rounded-xl border border-line bg-surface p-2.5">
                {routerIps.length > 0 ? (
                  <p className="text-xs text-ink-2">
                    Using your router{routerIps.length === 1 ? "" : "s"}:{" "}
                    <span className="font-semibold text-ink">
                      {routerIps
                        .map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip)
                        .join(", ")}
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-faint">No router available yet — add one first.</p>
                )}
              </div>
            ) : (
            <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-2.5">
              {sites.map(({ site, siteRouters }) => {
                const allSelected = siteRouters.length > 0 && siteRouters.every((r) => routerIps.includes(r.ip));
                return (
                  <div key={site.id} className="rounded-lg border border-line-soft p-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-2">
                        <Building2 size={11} />
                        {site.name}
                      </span>
                      {siteRouters.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleSite(siteRouters.map((r) => r.ip))}
                          className="text-[10px] font-semibold text-ink hover:underline"
                        >
                          {allSelected ? "Unselect site" : "Select whole site"}
                        </button>
                      )}
                    </div>
                    {siteRouters.length === 0 ? (
                      <p className="px-1 text-xs text-faint">No routers here yet.</p>
                    ) : (
                      <div className="grid gap-1 sm:grid-cols-2">
                        {siteRouters.map((r) => (
                          <label key={r.ip} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs text-ink-2 hover:bg-surface">
                            <input
                              type="checkbox"
                              checked={routerIps.includes(r.ip)}
                              onChange={() => toggleRouter(r.ip)}
                              className="h-3.5 w-3.5 rounded border-line accent-focus"
                            />
                            {r.name.split(" (")[0]}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {unassignedRouters.length > 0 && (
                <div className="rounded-lg border border-line-soft p-2">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-ink-2">
                    No site assigned
                  </span>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {unassignedRouters.map((r) => (
                      <label key={r.ip} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs text-ink-2 hover:bg-surface">
                        <input
                          type="checkbox"
                          checked={routerIps.includes(r.ip)}
                          onChange={() => toggleRouter(r.ip)}
                          className="h-3.5 w-3.5 rounded border-line accent-focus"
                        />
                        {r.name.split(" (")[0]}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {routers.length === 0 && <p className="text-xs text-faint">No routers available yet.</p>}
            </div>
            )}
            {routerIps.length === 0 && (
              <span className="mt-1 block text-xs text-red-600">Select at least one router.</span>
            )}
          </div>

            </>
          )}

          {!portalLogin.ok && <p className="text-sm font-semibold text-red-600">{portalLogin.message}</p>}

          <div className={`grid gap-4 ${isAgentMode ? "" : "sm:grid-cols-2"}`}>
            {!isAgentMode && (
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Batch Reference
              </span>
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Generated automatically when empty"
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
            </label>
            )}

            {!isAgentMode && (
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Prefix
              </span>
              <input
                value={prefix}
                onChange={(event) => setPrefix(event.target.value)}
                maxLength={1}
                placeholder="None"
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
              <span className="mt-1 block text-xs text-faint">
                Optional. 1 letter max.
              </span>
            </label>
            )}
          </div>

          {!isAgentMode && (
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Batch Note
            </span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              placeholder="Optional message printed by..."
              className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none focus:border-focus"
            />
          </label>
          )}

          {(currentAgent.isDefault || currentAgent.permissions["voucher.presets"] === "Allowed") && (
          <div className="rounded-xl border-2 border-blue-200 bg-surface p-4">
            <label className="flex items-center justify-between">
              <div>
                <span className="text-sm font-semibold text-ink-2">
                  Save these settings as a preset
                </span>
                <p className="text-xs text-muted">
                  Reuse this exact package, quantity, code format and router selection next time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaveAsPreset((current) => !current)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  saveAsPreset ? "bg-blue-500" : "bg-line"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                    saveAsPreset ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </label>
            {saveAsPreset && (
              <input
                autoFocus
                value={presetName}
                onChange={(event) => setPresetName(event.target.value)}
                placeholder={`e.g. "${packageName || "Package"} — ${resolveVoucherQuantity(quantity)} codes"`}
                className="mt-3 h-11 w-full rounded-xl border border-blue-200 bg-surface px-3 text-sm outline-none focus:border-blue-500"
              />
            )}
          </div>
          )}

          {isAgentMode && !currentAgent.routerIp && (
            <p className="rounded-xl border border-amber-300 bg-surface px-4 py-3 text-sm text-amber-800">
              Your admin hasn&apos;t assigned you a router yet, so vouchers can&apos;t be created. Ask them to assign
              one.
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={effectiveRouterIps.length === 0 || !sourceReady || !portalLogin.ok || (maxAffordable !== null && maxAffordable <= 0) || trialLeft === 0}
              className="flex-1 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-white  hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Generate Vouchers
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
