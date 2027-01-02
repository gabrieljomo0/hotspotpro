"use client";
import { useRouterLocks } from "@/components/dashboard/shared/useAccess";
import { UnpaidRoutersNote } from "@/components/dashboard/routers/UnpaidRouter";
import { CodeFormatOptions } from "@/components/dashboard/vouchers/CodeFormatOptions";
import { codeDefaults } from "@/components/dashboard/vouchers/codeDefaults";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { useState, useEffect, type FormEvent, type ReactNode, useMemo } from "react";
import { defaultPruneDays } from "@/components/dashboard/packages/prune";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/components/shared/useAppRouter";
import Link from "@/components/shared/AppLink";
import { Building2, Plus } from "lucide-react";
import { GroupBox, SectionHead } from "@/components/dashboard/packages/formBits";
import { codeLengthOf, codeLengthsFor } from "@/components/dashboard/vouchers/codeDefaults";

import { PresetPicker } from "@/components/dashboard/vouchers/PresetPicker";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ConnectedAgentBanner } from "@/components/dashboard/agents/ConnectedAgentBanner";
import type { VoucherCodeFormat, VoucherCountFrom, VoucherLimitBy } from "@/components/dashboard/shared/types";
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
} from "@/components/dashboard/vouchers/VoucherSource";
import { loginMethodForRouterIps } from "@/components/dashboard/vouchers/voucherLoginFromPortal";
import {
  VOUCHER_BATCH_DEFAULT,
  VOUCHER_BATCH_MAX,
  parseVoucherQuantityInput,
  resolveVoucherQuantity,
} from "@/components/dashboard/vouchers/voucherQuantity";
import { creatorPackageNames } from "@/components/dashboard/agents/agentPackages";
import {
  defaultRouterIpsForPackage,
  lockedRoutersFor,
  pickableRoutersForPackage,
} from "@/components/dashboard/vouchers/voucherRouterScope";

const TEXT_MAX = 10;

export default function CreateVoucherPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    packages,
    generateVoucherBatch,
    routers: physicalRouters,
    cloudGateways,
    businessLocations,
    currentAgent,
    voucherPresets,
    saveVoucherPreset,
    getCaptivePortalConfig,
    hotspotPolicySettings,
    addPackage,
    vouchers,
    showToast,
  } = useDashboard();
  // Vouchers can be made for routers and for virtual gateways (marked as such in the picker).
  const isUnpaid = useRouterLocks();
  const routers = useMemo(() => [...physicalRouters, ...cloudGateways].map((r) => ({ ...r, unpaid: isUnpaid(r.ip) })), [physicalRouters, cloudGateways, isUnpaid]);
  // Starting length, characters and prefix come from the main hotspot settings.
  const startCodes = codeDefaults(hotspotPolicySettings);

  // A "Voucher creator" picks only from their packages; with just one it is fixed.
  const onlyPackages = creatorPackageNames(currentAgent);
  const pickPackages = onlyPackages ? packages.filter((p) => onlyPackages.includes(p.name)) : packages;
  const lockedName = onlyPackages && onlyPackages.length === 1 ? onlyPackages[0] : null;
  const isLockedToDefaultPackage = !!lockedName;
  const [packageName, setPackageName] = useState(lockedName ?? "");
  const [quantity, setQuantity] = useState<number | "">(VOUCHER_BATCH_DEFAULT);
  const [prefix, setPrefix] = useState(startCodes.prefix);
  const [codeLength, setCodeLength] = useState(startCodes.codeLength);
  const [codeFormat, setCodeFormat] = useState<VoucherCodeFormat>(startCodes.codeFormat);
  const [reference, setReference] = useState("");
  const [limitBy, setLimitBy] = useState<VoucherLimitBy>("both");
  const [countFrom, setCountFrom] = useState<VoucherCountFrom>("signin");
  // Package = limits from an existing package. Custom = set them here (owner only).
  const canCustom = currentAgent.isDefault !== false && !isLockedToDefaultPackage;
  const [source, setSource] = useState<VoucherSourceMode>("package");
  const [custom, setCustom] = useState<CustomLimits>(DEFAULT_CUSTOM);
  // Defaults come from the package; changing the package resets them to that package's values.
  const lockedPkg = isLockedToDefaultPackage ? packages.find((p) => p.name === lockedName) : undefined;
  const [devices, setDevices] = useState(() => (lockedPkg?.devices && lockedPkg.devices >= 1 ? lockedPkg.devices : 1));
  const [pruneOn, setPruneOn] = useState(() => lockedPkg?.pruneEnabled === true);
  const [pruneDays, setPruneDays] = useState(() => lockedPkg?.pruneAfterDays ?? defaultPruneDays(lockedPkg));
  const [isGiveaway, setIsGiveaway] = useState(false);
  const [sendNotification, setSendNotification] = useState(false);
  const [notifyPhone, setNotifyPhone] = useState("");
  const [routerIps, setRouterIps] = useState<string[]>(() => {
    if (isLockedToDefaultPackage) {
      const pkg = packages.find((p) => p.name === lockedName);
      return defaultRouterIpsForPackage(pkg, routers);
    }
    // Nothing is chosen until a package (or Custom) is picked.
    return [];
  });
  const [siteKey, setSiteKey] = useState("");
  const [routersTouchedManually, setRoutersTouchedManually] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [saveAsPreset, setSaveAsPreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  const selectedPackage = source === "custom" ? undefined : packages.find((p) => p.name === packageName);
  const sourceReady = source === "custom" ? customPriceOk(custom) && (custom.limitBy === "days" || (custom.dataValue ?? 0) > 0) : !!packageName;
  const freeCap = source === "custom" ? custom.free : isFreePackage(selectedPackage);
  const trialLeft = source === "custom" ? null : freeTrialRemaining(selectedPackage, vouchers);
  const batchQty = capFreeQuantity(resolveVoucherQuantity(quantity), freeCap);
  const lockedRouters = lockedRoutersFor(selectedPackage, routers);
  const lockedNames = lockedRouters.map((r) => r.name.split(" (")[0]).join(", ");
  const pickable = pickableRoutersForPackage(selectedPackage, routers);


  // Group routers by their site so the picker can show "Site name" as a
  // header with that site's routers checkable underneath, plus a
  // select-all for the whole site in one click.
  const sites = businessLocations.map((site) => ({
    site,
    siteRouters: pickable.filter((r) => r.siteId === site.id),
  }));
  const unassignedRouters = pickable.filter((r) => !businessLocations.some((s) => s.id === r.siteId));

  // Sites that actually have routers (plus routers with no site). The picker
  // only ever offers these, and skips choices that have nothing to choose.
  const groups = [
    ...sites.filter((g) => g.siteRouters.length > 0).map((g) => ({ key: g.site.id, name: g.site.name, groupRouters: g.siteRouters })),
    ...(unassignedRouters.length > 0 ? [{ key: "__none__", name: "No site assigned", groupRouters: unassignedRouters }] : []),
  ];
  const touchedGroups = groups.filter((g) => g.groupRouters.some((r) => routerIps.includes(r.ip)));
  const activeKey = siteKey || (touchedGroups.length > 1 ? "__all__" : touchedGroups[0]?.key ?? groups[0]?.key ?? "");
  const activeGroup = groups.find((g) => g.key === activeKey);
  const onlyOneRouter = pickable.length === 1;

  function chooseSite(key: string) {
    setSiteKey(key);
    setRoutersTouchedManually(true);
    if (key === "__all__") {
      setRouterIps(pickable.map((r) => r.ip));
      return;
    }
    const group = groups.find((g) => g.key === key);
    // One router in the site: pick it for them. Several: they choose.
    setRouterIps(group && group.groupRouters.length === 1 ? [group.groupRouters[0].ip] : []);
  }

  // Routers load a moment after the page opens. If nothing is picked yet and
  // there is nothing to choose between, pick the router automatically.
  useEffect(() => {
    if (source === "package" && !packageName) return;
    if (routersTouchedManually || routerIps.length > 0 || siteKey) return;
    if (pickable.length === 1) setRouterIps([pickable[0].ip]);
    else if (activeGroup?.groupRouters.length === 1) setRouterIps([activeGroup.groupRouters[0].ip]); // shown as chosen, with nothing to tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routers, businessLocations, selectedPackage?.id, source]);

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    if (!presetId) {
      // "None": back to an empty form.
      if (!isLockedToDefaultPackage) setPackageName("");
      setRouterIps([]);
      setSiteKey("");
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
    applyPackageDefaults(preset.packageName);
    setQuantity(preset.quantity);
    setCodeFormat(preset.codeFormat);
    setCodeLength(codeLengthOf(preset.codeLength, "credentials"));
    setPrefix(preset.prefix);
    setLimitBy(preset.limitBy ?? "both");
    setCountFrom(preset.countFrom ?? "signin");
    setIsGiveaway(preset.isGiveaway);
    if (preset.routerIps.length > 0) {
      setSiteKey("");
      setRouterIps(preset.routerIps);
      setRoutersTouchedManually(true);
    }
  }

  useEffect(() => {
    const presetId = searchParams.get("preset");
    if (presetId) applyPreset(presetId);
    // Only run once on mount when arriving with a preset in the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyPackageDefaults(name: string) {
    const pkg = packages.find((p) => p.name === name);
    setDevices(pkg?.devices && pkg.devices >= 1 ? pkg.devices : 1);
    setPruneOn(pkg?.pruneEnabled === true);
    setPruneDays(pkg?.pruneAfterDays ?? defaultPruneDays(pkg));
    setLimitBy(pkg?.limitBy ?? "both");
    setCountFrom(pkg?.countFrom ?? "signin");
  }

  function handlePackageChange(name: string) {
    setPackageName(name);
    applyPackageDefaults(name);
    // Infer the router/site straight from the package — that's already
    // where it's sold — instead of making the admin pick it again. If
    // they've already hand-adjusted the router selection, don't stomp on
    // their choice when just re-checking the package.
    const pkg = packages.find((p) => p.name === name);
    const locked = lockedRoutersFor(pkg, routers);
    if (locked.length > 0) {
      // Locked package: always its own routers, whatever was picked before.
      setSiteKey("");
      setRoutersTouchedManually(false);
      setRouterIps(locked.map((r) => r.ip));
      return;
    }
    if (pkg?.applyToAllSites) {
      // Universal package: any router works, so the router is chosen here.
      if (!routersTouchedManually) {
        setSiteKey("");
        setRouterIps(defaultRouterIpsForPackage(pkg, routers));
      }
      return;
    }
    if (routersTouchedManually) {
      // Keep their pick, but only routers this package may sell on.
      const allowed = new Set(pickableRoutersForPackage(pkg, routers).map((r) => r.ip));
      const kept = routerIps.filter((ip) => allowed.has(ip));
      if (allowed.size === 0 || kept.length > 0) {
        if (allowed.size > 0) setRouterIps(kept);
        return;
      }
      // None of their routers sells this package: start over.
      setRoutersTouchedManually(false);
    }
    setSiteKey("");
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

  const portalLogin = loginMethodForRouterIps(routerIps, getCaptivePortalConfig);
  const loginMethod = portalLogin.ok ? portalLogin.loginMethod : "code";
  const realLength = codeLengthOf(codeLength, loginMethod);

  // One text per voucher. The new vouchers take a moment to reach the server, so a "not found" is tried again.
  async function textCodes(codes: string[], phone: string) {
    let sent = 0;
    let problem = "";
    for (const code of codes) {
      for (let i = 0; i < 6; i += 1) {
        await new Promise((r) => setTimeout(r, i || !sent ? 1500 : 0));
        const r = await fetch("/api/sms/voucher", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, phone }) }).catch(() => null);
        const data = ((await r?.json().catch(() => null)) ?? {}) as { message?: string };
        if (r?.ok) sent += 1;
        problem = r?.ok ? "" : data.message ?? "Could not reach the server.";
        if (r && r.status !== 404) break;
      }
      if (problem) break;
    }
    showToast(problem ? `${sent} of ${codes.length} texted to ${phone}. ${problem}` : `Voucher code${codes.length === 1 ? "" : "s"} texted to ${phone}.`);
  }

  function createBatch() {
    if (!sourceReady || routerIps.length === 0 || !portalLogin.ok) return null;

    // Custom: reuse the hidden package with these exact limits, or make it now.
    let batchPackage = selectedPackage;
    if (source === "custom") {
      batchPackage = findCustomPackage(packages, custom) ?? addPackage(customPackageInput(custom, routerIps)) ?? undefined;
      if (!batchPackage) return null;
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
      note: "",
      isGiveaway,
      routerIps,
      assignedAgentIds: [],
      loginMethod,
      limitBy: source === "custom" ? custom.limitBy : limitBy,
      countFrom: source === "custom" ? custom.countFrom : countFrom,
      devices: source === "custom" ? custom.devices : devices,
      pruneEnabled: pruneOn,
      pruneAfterDays: pruneDays,
    });

    if (batch && sendNotification && batchQty <= TEXT_MAX && notifyPhone.trim()) void textCodes(batch.codes, notifyPhone.trim());

    if (batch && saveAsPreset && presetName.trim()) {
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
        routerIps,
      });
    }

    return batch;
  }

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    const batch = createBatch();
    if (!batch) return;
    router.push(`/dashboards/vouchers/batch/${batch.id}`);
  }

  function handleCreateAndCreateAnother(event: FormEvent) {
    event.preventDefault();
    const batch = createBatch();
    if (!batch) return;
    // Reset only the identity fields, keep the settings for the next one
    setReference("");
    setSaveAsPreset(false);
    setPresetName("");
  }

  const usablePresets = currentAgent.isDefault
    ? voucherPresets
    : voucherPresets.filter((p) => p.ownerAgentId === currentAgent.id || p.pushedToAgentIds.includes(currentAgent.id));
  const canSavePreset = currentAgent.isDefault || currentAgent.permissions["voucher.presets"] === "Allowed";
  const allUnpaid = routerIps.length > 0 && routerIps.every((ip) => routers.find((r) => r.ip === ip)?.unpaid);
  const createBlocked = routerIps.length === 0 || allUnpaid || !portalLogin.ok || !sourceReady || trialLeft === 0 || (saveAsPreset && !presetName.trim());
  const qtyMax = trialLeft !== null ? Math.max(1, trialLeft) : freeCap ? FREE_VOUCHER_MAX : VOUCHER_BATCH_MAX;

  return (
    <section className="mx-auto w-full max-w-3xl">

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Create vouchers</h1>
        <ConnectedAgentBanner className="" />
      </div>

      <form className="space-y-4" data-testid="create-vouchers-page" onSubmit={handleCreate}>
        {usablePresets.length > 0 && (
          <PresetPicker presets={usablePresets} appliedId={selectedPresetId} onApply={applyPreset} className="bg-surface" />
        )}

        <GroupBox must testId="voucher-must" note="Fill these, then press Create.">
          <section className="py-4" data-testid="voucher-package-step">
            <SectionHead
              step={1}
              must
              title="Package"
              info="The package sets the price, time, data, speed and devices. Its router fills in by itself."
              right={
                source === "package" && !isLockedToDefaultPackage ? (
                  <Link href="/dashboards/packages/create" className="inline-flex items-center gap-1 text-xs font-bold text-[#16a34a] hover:underline">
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
                onChange={(next) => {
                  setCustom(next);
                  if (next.free) setQuantity((q) => capFreeQuantity(resolveVoucherQuantity(q), true));
                }}
              />
            ) : packages.length === 0 ? (
              <p className="mt-2 rounded-xl border-2 border-dashed border-amber-300 bg-surface px-4 py-3 text-sm font-semibold text-amber-800">
                No packages yet. Make one first with New package.
              </p>
            ) : isLockedToDefaultPackage ? (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2.5">
                <span className="text-sm font-bold text-ink">{packageName}</span>
                <span className="rounded-full bg-[#16a34a] px-2 py-0.5 text-[10px] font-bold text-white">Your package</span>
              </div>
            ) : (
              <div className={canCustom ? "mt-3" : ""}>
                <select
                  required
                  aria-label="Package"
                  data-testid="voucher-package-select"
                  value={packageName}
                  onChange={(event) => handlePackageChange(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
                >
                  <option value="" disabled>
                    Choose a package
                  </option>
                  {pickPackages.map((pkg) => (
                    <option key={pkg.id} value={pkg.name}>
                      {pkg.name} · {localizeAmountString(pkg.price)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {source === "package" && <PackageLimitsSummary pkg={selectedPackage} />}
          </section>

          <section className="py-4">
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
                {trialLeft !== null ? `Free trial: ${trialLeft} of 5 left` : freeCap ? `Free: up to ${FREE_VOUCHER_MAX}` : `vouchers · up to ${VOUCHER_BATCH_MAX}`}
              </span>
            </div>
            </div>
            <BatchNameField value={reference} onChange={setReference} />
            </div>
          </section>

          <section className="py-4" data-testid="voucher-router-picker">
            <SectionHead step={3} must title="Router" info="Vouchers only work on the routers chosen here." />
            {source === "package" && !packageName ? (
              <p data-testid="router-wait" className="text-sm text-faint">
                Choose a package first.
              </p>
            ) : pickable.length === 0 ? (
              !routers.length && <p className="text-sm text-faint">No router yet. Add one first.</p>
            ) : lockedRouters.length > 0 ? (
              <p data-testid="router-locked" className="text-sm text-ink-2">
                <b className="text-ink">{lockedNames}</b>
                <span className="text-muted"> · set by the package</span>
              </p>
            ) : onlyOneRouter ? (
              <p data-testid="router-auto" className="text-sm text-ink-2">
                <b className="text-ink">{pickable[0].name.split(" (")[0]}</b>
                {groups[0] && groups[0].key !== "__none__" && <span className="text-muted"> · {groups[0].name}</span>}
              </p>
            ) : (
              <div className="space-y-3">
                {groups.length > 1 && (
                  <select
                    aria-label="Site"
                    data-testid="voucher-site"
                    value={activeKey}
                    onChange={(event) => chooseSite(event.target.value)}
                    className="h-10 w-full max-w-sm rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
                  >
                    {groups.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.name} ({g.groupRouters.length} router{g.groupRouters.length === 1 ? "" : "s"})
                      </option>
                    ))}
                    <option value="__all__">All sites (every router)</option>
                  </select>
                )}
                {activeKey === "__all__" ? (
                  <p data-testid="router-all" className="text-sm text-ink-2">
                    All <b className="text-ink">{pickable.length} routers</b>
                  </p>
                ) : activeGroup && activeGroup.groupRouters.length === 1 ? (
                  <p data-testid="router-auto" className="text-sm text-ink-2">
                    <b className="text-ink">{activeGroup.groupRouters[0].name.split(" (")[0]}</b>
                    <span className="text-muted"> · {activeGroup.name}</span>
                  </p>
                ) : activeGroup ? (
                  <div data-testid="router-choose" className="rounded-xl border border-line bg-surface p-2.5">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-2">
                        <Building2 size={12} />
                        {activeGroup.name}
                      </span>
                      <button
                        type="button"
                        data-testid="select-site-routers"
                        onClick={() => toggleSite(activeGroup.groupRouters.map((r) => r.ip))}
                        className="text-[11px] font-semibold text-ink hover:underline"
                      >
                        {activeGroup.groupRouters.every((r) => routerIps.includes(r.ip)) ? "Unselect all" : "Select all"}
                      </button>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {activeGroup.groupRouters.map((r) => (
                        <label key={r.ip} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink-2 hover:bg-soft">
                          <input
                            type="checkbox"
                            data-testid="voucher-router"
                            checked={routerIps.includes(r.ip)}
                            onChange={() => toggleRouter(r.ip)}
                            className="h-4 w-4 rounded border-line accent-focus"
                          />
                          {r.name.split(" (")[0]}
                          {r.vendor === "Cloud" && <span className="ml-1 text-[10px] font-bold uppercase text-muted">virtual gateway</span>}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
            {routerIps.length === 0 && pickable.length > 0 && (source === "custom" || !!packageName) && (
              <p data-testid="router-required" className="mt-1 text-xs font-semibold text-red-600">
                Tick at least one router.
              </p>
            )}
            {(source === "custom" || !!packageName) && <UnpaidRoutersNote routers={lockedRouters.length ? lockedRouters : routers} />}
          </section>
        </GroupBox>

        <GroupBox must={false} testId="voucher-optional" note="Leave as they are, or change if you need to.">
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
                <input aria-label="Prefix" value={prefix} onChange={(event) => setPrefix(event.target.value)} maxLength={1} placeholder="None" className={`${smallInput} w-20`} />
              </Row>
            </div>
          </section>

          {source === "package" && packageName && (
            <section className="space-y-3 py-4" data-testid="voucher-devices-prune">
              <SectionHead
                step={5}
                must={false}
                title="Devices & clean-up"
                info="Devices: how many phones can use one voucher at the same time. Clean-up: remove used-up vouchers after the days you set from first login."
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Row label="Devices">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    aria-label="Devices per voucher"
                    data-testid="voucher-devices"
                    value={devices}
                    onChange={(event) => setDevices(Math.max(1, Math.min(50, Math.floor(Number(event.target.value) || 1))))}
                    className={`${smallInput} w-20`}
                  />
                  <span className="text-xs text-muted">Package: {selectedPackage?.devices ?? 1}</span>
                </Row>
                <Row label="Clean up">
                  <label className="inline-flex items-center gap-2 text-sm text-ink-2">
                    <input type="checkbox" data-testid="voucher-prune-on" checked={pruneOn} onChange={(event) => setPruneOn(event.target.checked)} className="h-4 w-4 accent-focus" />
                    On
                  </label>
                  {pruneOn && (
                    <span className="inline-flex items-center gap-1.5 text-sm text-ink-2">
                      after
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        aria-label="Clean up after days"
                        data-testid="voucher-prune-days"
                        value={pruneDays}
                        onChange={(event) => setPruneDays(Math.max(1, Math.min(3650, Math.floor(Number(event.target.value) || 1))))}
                        className={`${smallInput} w-20`}
                      />
                      days
                    </span>
                  )}
                </Row>
              </div>
            </section>
          )}

          <section className="space-y-3 py-4" data-testid="batch-extras">
            <SectionHead step={source === "package" && packageName ? 6 : 5} must={false} title="Giveaway and SMS" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Row label="Giveaway">
                <Toggle on={isGiveaway} onClick={() => setIsGiveaway((current) => !current)} label="Mark as giveaway" testId="voucher-giveaway" />
                <span className="text-xs text-muted">Not counted as sales</span>
              </Row>
              <Row label="Send by SMS">
                <Toggle on={sendNotification} onClick={() => setSendNotification((current) => !current)} label="Send the codes by SMS" testId="voucher-notify" />
                {sendNotification && batchQty > TEXT_MAX && <span className="text-xs font-semibold text-amber-700">Up to {TEXT_MAX} vouchers at a time.</span>}
                {sendNotification && batchQty <= TEXT_MAX && (
                  <input
                    aria-label="Recipient phone number"
                    value={notifyPhone}
                    onChange={(event) => setNotifyPhone(event.target.value)}
                    placeholder="Phone, e.g. 024 123 4567"
                    className={`${smallInput} w-full max-w-[14rem]`}
                  />
                )}
              </Row>
            </div>
          </section>

          {canSavePreset && (
            <section className="space-y-2 py-4" data-testid="voucher-preset-step">
              <SectionHead
                step={source === "package" && packageName ? 7 : 6}
                must={false}
                title="Save as preset"
                info="Keeps this package, number, code and routers so next time you just pick the preset."
              />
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
                    className={`${smallInput} min-w-0 flex-1`}
                  />
                )}
              </div>
            </section>
          )}
        </GroupBox>

        {!portalLogin.ok && <p className="text-sm font-semibold text-red-600">{portalLogin.message}</p>}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            data-testid="voucher-create-submit"
            disabled={createBlocked}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={16} />
            Create {batchQty} voucher{batchQty === 1 ? "" : "s"}
          </button>
          <button
            type="button"
            onClick={handleCreateAndCreateAnother}
            disabled={createBlocked}
            className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create &amp; make another
          </button>
          <Link href="/dashboards/vouchers" className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft">
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}

const smallSelect = "h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus";
const smallInput = "h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus";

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
