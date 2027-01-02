"use client";
import { useRouterLocks } from "@/components/dashboard/shared/useAccess";
import { UnpaidRoutersNote } from "@/components/dashboard/routers/UnpaidRouter";
import { codeDefaults } from "./codeDefaults";
import { creatorPackageNames } from "@/components/dashboard/agents/agentPackages";

// The "Create vouchers" popup. A green "Fill these" box holds what every batch needs (package,
// how many, router); an "Optional" box holds code length/characters/prefix, batch reference, note,
// giveaway and "save as preset".
// If the selected package's agent has wallet-funding turned on, this
// shows a hint about the balance capping how many they can generate.
//
// Presets: pick a saved one at the top ("Use a preset") to fill the form, or
// flip "Save these settings as a preset" to store this exact setup for
// next time — both happen right here, in one submit, no extra screen.
// Pushing a freshly-created batch to agents lives on the batch page
// itself (any time after creation), not in this form.

import { sym, localizeAmountString } from "@/components/dashboard/shared/currency";
import { useState, useEffect, type FormEvent, type ReactNode, useMemo } from "react";
import Link from "@/components/shared/AppLink";
import { X, Sparkles, Wallet, Building2, Plus } from "lucide-react";

import { GroupBox, SectionHead } from "../packages/formBits";
import { CodeFormatOptions } from "./CodeFormatOptions";
import { codeLengthOf, codeLengthsFor } from "./codeDefaults";

import { PresetPicker } from "@/components/dashboard/vouchers/PresetPicker";
import { useDashboard } from "../context/DashboardContext";
import type { VoucherCodeFormat, VoucherCountFrom, VoucherLimitBy } from "../shared/types";
import {
  CustomLimitsFields,
  BatchNameField,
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
    routers: physicalRouters,
    cloudGateways,
    businessLocations,
    agents,
    voucherPresets,
    saveVoucherPreset,
    getCaptivePortalConfig,
    hotspotPolicySettings,
    addPackage,
    vouchers,
  } = useDashboard();
  // Vouchers can be made for routers and for virtual gateways (marked as such in the picker).
  const isUnpaid = useRouterLocks();
  const routers = useMemo(() => [...physicalRouters, ...cloudGateways].map((r) => ({ ...r, unpaid: isUnpaid(r.ip) })), [physicalRouters, cloudGateways, isUnpaid]);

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
            p.pushedToAgentIds.includes(currentAgent.id)) &&
          (!creatorPackageNames(currentAgent) || creatorPackageNames(currentAgent)!.includes(p.name)),
      );

  // A "Voucher creator" with just one package has it fixed; with several they pick from theirs.
  const onlyPackages = creatorPackageNames(currentAgent);
  const lockedName = onlyPackages && onlyPackages.length === 1 ? onlyPackages[0] : null;
  const isLockedToDefaultPackage = !!lockedName;
  const lockPackageToBatch = !!appendToBatchId && !!initialPackageName;
  // Package = limits from an existing package. Custom = the owner sets them here (owner only, new batches).
  const canCustom = currentAgent.isDefault && !appendToBatchId && !isLockedToDefaultPackage;
  const [source, setSource] = useState<VoucherSourceMode>("package");
  const [custom, setCustom] = useState<CustomLimits>(DEFAULT_CUSTOM);
  // Starts empty: nothing is chosen until the person picks a package (or a preset).
  const startPackage = initialPackageName || (isLockedToDefaultPackage ? lockedName! : "");
  const [packageName, setPackageName] = useState(startPackage);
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
  const [routerIps, setRouterIps] = useState<string[]>(() =>
    initialRouterIps?.length
      ? initialRouterIps
      : startPackage
        ? defaultRouterIpsForPackage(packages.find((p) => p.name === startPackage), routers)
        : [],
  );
  const [routersTouchedManually, setRoutersTouchedManually] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [saveAsPreset, setSaveAsPreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    if (!presetId) {
      // "None": back to an empty form.
      setPackageName(startPackage);
      setRouterIps(startPackage ? defaultRouterIpsForPackage(packages.find((p) => p.name === startPackage), routers) : []);
      setRoutersTouchedManually(false);
      setQuantity(VOUCHER_BATCH_DEFAULT);
      setCodeFormat(startCodes.codeFormat);
      setCodeLength(startCodes.codeLength);
      setPrefix(startCodes.prefix);
      setIsGiveaway(false);
      setSource("package");
      return;
    }
    const preset = voucherPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setPackageName(preset.packageName);
    setQuantity(preset.quantity);
    setCodeFormat(preset.codeFormat);
    setCodeLength(codeLengthOf(preset.codeLength, "credentials"));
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
  // Routers wait for a package (or Custom). With only one router to choose, it is used.
  const routerReady = source === "custom" || !!packageName;
  const effectiveRouterIps = isAgentMode
    ? currentAgent.routerIp
      ? [currentAgent.routerIp]
      : []
    : !routerReady
      ? []
      : routerIps.length === 0 && pickable.length === 1
        ? [pickable[0].ip]
        : routerIps;
  const agentRouterName = isAgentMode
    ? routers.find((r) => r.ip === currentAgent.routerIp)?.name.split(" (")[0] ?? null
    : null;

  const allUnpaid = effectiveRouterIps.length > 0 && effectiveRouterIps.every((ip) => routers.find((r) => r.ip === ip)?.unpaid);
  const portalLogin = loginMethodForRouterIps(effectiveRouterIps, getCaptivePortalConfig);
  const loginMethod = portalLogin.ok ? portalLogin.loginMethod : "code";
  const realLength = codeLengthOf(codeLength, loginMethod);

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
      codeLength: realLength,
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
        codeLength: realLength,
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

  // Presets this person may use: the owner sees all; an agent sees their own and ones pushed to them.
  const usablePresets = currentAgent.isDefault
    ? voucherPresets
    : voucherPresets.filter((p) => p.ownerAgentId === currentAgent.id || p.pushedToAgentIds.includes(currentAgent.id));
  const canSavePreset = currentAgent.isDefault || currentAgent.permissions["voucher.presets"] === "Allowed";
  const showOptional = !isAgentMode || canSavePreset;
  const routerNames = (ips: string[]) => ips.map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip).join(", ");
  const qtyMax = trialLeft !== null ? Math.max(1, trialLeft) : freeCap ? FREE_VOUCHER_MAX : VOUCHER_BATCH_MAX;
  // Step numbers: 1-3 in the green box; the optional ones follow (agents skip Code and Batch).
  const presetStep = isAgentMode ? 4 : 6;

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line-soft bg-surface px-5 py-4">
          <h2 className="flex items-center gap-2 text-lg font-black text-ink">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Sparkles size={16} />
            </span>
            {appendToBatchId ? "Add more vouchers" : "Create vouchers"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5" data-testid="generate-vouchers-form">
          {usablePresets.length > 0 && !appendToBatchId && (
            <PresetPicker presets={usablePresets} appliedId={selectedPresetId} onApply={applyPreset} className="bg-soft/50" />
          )}

          <GroupBox must testId="voucher-must" note="Fill these, then press Create.">
            <section className="py-4" data-testid="voucher-package-step">
              <SectionHead
                step={1}
                must
                title="Package"
                info="The package sets the price, time, data, speed and devices. Its router fills in by itself."
                right={
                  source === "package" &&
                  !isLockedToDefaultPackage &&
                  (currentAgent.isDefault || currentAgent.permissions["packages.create"] === "Allowed") ? (
                    <Link
                      href={currentAgent.isDefault ? "/dashboards/packages/create" : `/agent-portal/${currentAgent.id}/packages/create`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#16a34a] hover:underline"
                    >
                      <Plus size={12} />
                      New package
                    </Link>
                  ) : undefined
                }
              />
              {canCustom && <VoucherSourceToggle mode={source} onMode={setSource} />}

              {source === "custom" ? (
                <CustomLimitsFields
                  value={custom}
                  onChange={(nextCustom) => {
                    setCustom(nextCustom);
                    if (nextCustom.free) setQuantity((q) => capFreeQuantity(resolveVoucherQuantity(q), true));
                  }}
                />
              ) : packages.length === 0 ? (
                <p className="mt-2 rounded-xl border-2 border-dashed border-amber-300 bg-surface px-4 py-3 text-sm font-semibold text-amber-800">
                  {currentAgent.isDefault || currentAgent.permissions["packages.create"] === "Allowed"
                    ? "No packages yet. Make one first with New package."
                    : "No packages yet. Ask your admin to give you one."}
                </p>
              ) : isLockedToDefaultPackage || lockPackageToBatch ? (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2.5">
                  <span className="text-sm font-bold text-ink">{packageName}</span>
                  <span className="rounded-full bg-[#16a34a] px-2 py-0.5 text-[10px] font-bold text-white">
                    {lockPackageToBatch ? "This batch's package" : "Your package"}
                  </span>
                </div>
              ) : (
                <div className={canCustom ? "mt-3" : ""}>
                  <select
                    required
                    data-testid="voucher-package-select"
                    aria-label="Package"
                    value={packageName}
                    onChange={(event) => handlePackageChange(event.target.value)}
                    className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
                  >
                    <option value="" disabled>
                      Choose a package
                    </option>
                    {packages.map((pkg) => (
                      <option key={pkg.id} value={pkg.name}>
                        {pkg.name} · {localizeAmountString(pkg.price)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {source === "package" && <PackageLimitsSummary pkg={selectedPackage} />}
              {source === "package" && currentAgent.requiresWalletFunding && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                  <Wallet size={13} />
                  {maxAffordable !== null
                    ? `Wallet ${sym()} ${currentAgent.walletBalance.toLocaleString()} covers up to ${maxAffordable}.`
                    : "Your wallet balance limits how many you can make."}
                </p>
              )}
            </section>

            <section className="py-4" data-testid="batch-basics">
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div>
              <SectionHead step={2} must title="How many" />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={qtyMax}
                  aria-label="How many vouchers"
                  data-testid="voucher-quantity"
                  value={quantity === "" ? "" : capFreeQuantity(quantity, freeCap)}
                  onChange={(event) => setQuantity(parseVoucherQuantityInput(event.target.value))}
                  onBlur={() => {
                    if (quantity === "") setQuantity(capFreeQuantity(VOUCHER_BATCH_DEFAULT, freeCap));
                    else setQuantity(capFreeQuantity(resolveVoucherQuantity(quantity), freeCap));
                  }}
                  className="h-11 w-28 rounded-xl border border-line bg-surface px-3 text-base font-bold text-ink outline-none focus:border-focus"
                />
                <span className="text-sm text-muted">
                  {trialLeft !== null
                    ? `Free trial: ${trialLeft} of 5 left`
                    : freeCap
                      ? `Free: up to ${FREE_VOUCHER_MAX}`
                      : `vouchers · up to ${VOUCHER_BATCH_MAX}`}
                </span>
              </div>
              </div>
              {!appendToBatchId && <BatchNameField value={reference} onChange={setReference} />}
              </div>
            </section>

            <section className="py-4" data-testid="voucher-router-step">
              <SectionHead
                step={3}
                must
                title="Router"
                info="Vouchers only work on the routers ticked here."
                right={
                  !isAgentMode && routerReady && lockedRouters.length === 0 && pickable.length > 1 ? (
                    <button type="button" onClick={() => setRouterIps(pickable.map((r) => r.ip))} className="text-xs font-bold text-ink hover:underline">
                      Select all
                    </button>
                  ) : undefined
                }
              />
              {isAgentMode ? (
                <p className="text-sm text-ink-2">
                  {agentRouterName ? (
                    <>
                      Your router: <b className="text-ink">{agentRouterName}</b>
                    </>
                  ) : (
                    <span className="font-semibold text-amber-700">No router assigned to you yet. Ask your admin.</span>
                  )}
                </p>
              ) : !routerReady ? (
                <p data-testid="router-wait" className="text-sm text-faint">
                  Choose a package first.
                </p>
              ) : lockedRouters.length > 0 ? (
                <p data-testid="router-locked" className="text-sm text-ink-2">
                  <b className="text-ink">{lockedRouters.map((r) => r.name.split(" (")[0]).join(", ")}</b>
                  <span className="text-muted"> · set by the package</span>
                </p>
              ) : pickable.length <= 1 ? (
                <p data-testid="router-auto" className="text-sm text-ink-2">
                  {effectiveRouterIps.length > 0 ? <b className="text-ink">{routerNames(effectiveRouterIps)}</b> : routers.length ? null : <span className="text-faint">No router yet. Add one first.</span>}
                </p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-2.5">
                  {sites.map(({ site, siteRouters }) => {
                    const allSelected = siteRouters.length > 0 && siteRouters.every((r) => routerIps.includes(r.ip));
                    if (siteRouters.length === 0) return null;
                    return (
                      <div key={site.id} className="rounded-lg border border-line-soft p-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-2">
                            <Building2 size={11} />
                            {site.name}
                          </span>
                          <button type="button" onClick={() => toggleSite(siteRouters.map((r) => r.ip))} className="text-[10px] font-semibold text-ink hover:underline">
                            {allSelected ? "Unselect site" : "Whole site"}
                          </button>
                        </div>
                        <div className="grid gap-1 sm:grid-cols-2">
                          {siteRouters.map((r) => (
                            <label key={r.ip} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm text-ink-2 hover:bg-soft">
                              <input type="checkbox" checked={routerIps.includes(r.ip)} onChange={() => toggleRouter(r.ip)} className="h-4 w-4 accent-focus" />
                              {r.name.split(" (")[0]}
                          {r.vendor === "Cloud" && <span className="ml-1 text-[10px] font-bold uppercase text-muted">virtual gateway</span>}
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {unassignedRouters.length > 0 && (
                    <div className="rounded-lg border border-line-soft p-2">
                      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-ink-2">No site</span>
                      <div className="grid gap-1 sm:grid-cols-2">
                        {unassignedRouters.map((r) => (
                          <label key={r.ip} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm text-ink-2 hover:bg-soft">
                            <input type="checkbox" checked={routerIps.includes(r.ip)} onChange={() => toggleRouter(r.ip)} className="h-4 w-4 accent-focus" />
                            {r.name.split(" (")[0]}
                          {r.vendor === "Cloud" && <span className="ml-1 text-[10px] font-bold uppercase text-muted">virtual gateway</span>}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  {routers.length === 0 && <p className="text-xs text-faint">No routers yet.</p>}
                </div>
              )}
              {routerReady && <UnpaidRoutersNote routers={isAgentMode ? routers.filter((r) => r.ip === currentAgent.routerIp) : lockedRouters.length ? lockedRouters : routers} />}
              {!isAgentMode && routerReady && pickable.length > 0 && effectiveRouterIps.length === 0 && <p className="mt-1 text-xs font-semibold text-red-600">Tick at least one router.</p>}
            </section>
          </GroupBox>

          {showOptional && (
            <GroupBox must={false} testId="voucher-optional" note="Leave as they are, or change if you need to.">
              {!isAgentMode && (
                <section className="space-y-3 py-4" data-testid="voucher-code-step">
                  <SectionHead step={4} must={false} title="Code" info="Longer codes are harder to guess. 4 characters can be picked only when the router's login page asks for a username and password. The prefix is one letter or number put in front of every code." />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Row label="Length">
                      <select aria-label="Code length" data-testid="voucher-code-length" value={realLength} onChange={(event) => setCodeLength(Number(event.target.value))} className={smallSelect}>
                        {codeLengthsFor(loginMethod).map((len) => (
                          <option key={len} value={len}>
                            {len} characters
                          </option>
                        ))}
                      </select>
                    </Row>
                    <Row label="Characters">
                      <select
                        aria-label="Code characters"
                        data-testid="voucher-code-format"
                        value={codeFormat}
                        onChange={(event) => setCodeFormat(event.target.value as VoucherCodeFormat)}
                        className={smallSelect}
                      >
                        <CodeFormatOptions />
                      </select>
                    </Row>
                    <Row label="Prefix">
                      <input
                        aria-label="Prefix"
                        value={prefix}
                        onChange={(event) => setPrefix(event.target.value)}
                        maxLength={1}
                        placeholder="None"
                        className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus"
                      />
                    </Row>
                  </div>
                </section>
              )}

              {!isAgentMode && (
                <section className="space-y-3 py-4" data-testid="voucher-batch-step">
                  <SectionHead step={5} must={false} title="Note and giveaway" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Row label="Note">
                      <input
                        aria-label="Batch note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="Printed with the vouchers"
                        className="h-9 w-full max-w-xs rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus"
                      />
                    </Row>
                    <Row label="Giveaway">
                      <Toggle on={isGiveaway} onClick={() => setIsGiveaway((current) => !current)} label="Mark as giveaway" testId="voucher-giveaway" />
                      <span className="text-xs text-muted">Not counted as sales</span>
                    </Row>
                  </div>
                </section>
              )}

              {canSavePreset && (
                <section className="space-y-2 py-4" data-testid="voucher-preset-step">
                  <SectionHead step={presetStep} must={false} title="Save as preset" info="Keeps this package, number, code and routers so next time you just pick the preset." />
                  <div className="flex flex-wrap items-center gap-2">
                    <Toggle on={saveAsPreset} onClick={() => setSaveAsPreset((current) => !current)} label="Save these settings as a preset" testId="voucher-save-preset" />
                    {saveAsPreset && (
                      <input
                        autoFocus
                        aria-label="Preset name"
                        data-testid="voucher-preset-name"
                        value={presetName}
                        onChange={(event) => setPresetName(event.target.value)}
                        placeholder={`e.g. ${packageName || "Package"} × ${resolveVoucherQuantity(quantity)}`}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus"
                      />
                    )}
                  </div>
                </section>
              )}
            </GroupBox>
          )}

          {!portalLogin.ok && <p className="text-sm font-semibold text-red-600">{portalLogin.message}</p>}

          <div className="flex gap-2">
            <button
              type="submit"
              data-testid="voucher-create-submit"
              disabled={
                effectiveRouterIps.length === 0 ||
                allUnpaid ||
                !sourceReady ||
                !portalLogin.ok ||
                (maxAffordable !== null && maxAffordable <= 0) ||
                trialLeft === 0 ||
                (saveAsPreset && !presetName.trim())
              }
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus size={16} />
              {appendToBatchId ? "Add vouchers" : `Create ${batchQty} voucher${batchQty === 1 ? "" : "s"}`}
            </button>
            <button type="button" onClick={onClose} className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const smallSelect = "h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2 [&>input]:w-full [&>input]:max-w-none [&>select]:w-full">{children}</div>
    </div>
  );
}

function Toggle({ on, onClick, label, testId }: { on: boolean; onClick: () => void; label: string; testId: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-testid={testId}
      onClick={onClick}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#16a34a]" : "bg-line"}`}
    >
      <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}
