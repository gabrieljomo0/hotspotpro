"use client";
import { codeDefaults } from "@/components/dashboard/vouchers/codeDefaults";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { useState, useEffect, type FormEvent } from "react";
import { defaultPruneDays } from "@/components/dashboard/packages/prune";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Building2, Plus } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ConnectedAgentBanner } from "@/components/dashboard/agents/ConnectedAgentBanner";
import type { VoucherCodeFormat, VoucherCountFrom, VoucherLimitBy } from "@/components/dashboard/shared/types";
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
} from "@/components/dashboard/vouchers/VoucherSource";
import { loginMethodForRouterIps } from "@/components/dashboard/vouchers/voucherLoginFromPortal";
import {
  VOUCHER_BATCH_DEFAULT,
  VOUCHER_BATCH_MAX,
  parseVoucherQuantityInput,
  resolveVoucherQuantity,
} from "@/components/dashboard/vouchers/voucherQuantity";
import {
  defaultRouterIpsForPackage,
  lockedRoutersFor,
  pickableRoutersForPackage,
} from "@/components/dashboard/vouchers/voucherRouterScope";

export default function CreateVoucherPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    packages,
    generateVoucherBatch,
    routers,
    businessLocations,
    currentAgent,
    voucherPresets,
    saveVoucherPreset,
    getCaptivePortalConfig,
    hotspotPolicySettings,
    addPackage,
    vouchers,
  } = useDashboard();
  // Starting length, characters and prefix come from the main hotspot settings.
  const startCodes = codeDefaults(hotspotPolicySettings);

  const isLockedToDefaultPackage = currentAgent.dashboardMode === "voucherCreator" && !!currentAgent.defaultPackageName;
  const [packageName, setPackageName] = useState(isLockedToDefaultPackage ? currentAgent.defaultPackageName! : "");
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
  const lockedPkg = isLockedToDefaultPackage ? packages.find((p) => p.name === currentAgent.defaultPackageName) : undefined;
  const [devices, setDevices] = useState(() => (lockedPkg?.devices && lockedPkg.devices >= 1 ? lockedPkg.devices : 1));
  const [pruneOn, setPruneOn] = useState(() => lockedPkg?.pruneEnabled === true);
  const [pruneDays, setPruneDays] = useState(() => lockedPkg?.pruneAfterDays ?? defaultPruneDays(lockedPkg));
  const [isGiveaway, setIsGiveaway] = useState(false);
  const [sendNotification, setSendNotification] = useState(false);
  const [notifyPhone, setNotifyPhone] = useState("");
  const [routerIps, setRouterIps] = useState<string[]>(() => {
    if (isLockedToDefaultPackage) {
      const pkg = packages.find((p) => p.name === currentAgent.defaultPackageName);
      return defaultRouterIpsForPackage(pkg, routers);
    }
    // Only one router on the whole account: use it. Otherwise it is picked below.
    return routers.length === 1 ? [routers[0].ip] : [];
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
  // Universal / demo-scoped packages expose live linked routers, not seed IPs.
  const isUniversal = !!selectedPackage?.applyToAllSites;
  const lockedRouters = lockedRoutersFor(selectedPackage, routers);
  const lockedNames = lockedRouters.map((r) => r.name.split(" (")[0]).join(", ");
  const pickable = pickableRoutersForPackage(selectedPackage, routers);

  const selectedPackageSite = selectedPackage?.applySiteId
    ? businessLocations.find((s) => s.id === selectedPackage.applySiteId)
    : null;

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
    if (routersTouchedManually || routerIps.length > 0 || siteKey) return;
    if (pickable.length === 1) setRouterIps([pickable[0].ip]);
    else if (groups.length === 1 && groups[0].groupRouters.length === 1) setRouterIps([groups[0].groupRouters[0].ip]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routers, businessLocations, selectedPackage?.id]);

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    if (!presetId) return;
    const preset = voucherPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setPackageName(preset.packageName);
    applyPackageDefaults(preset.packageName);
    setQuantity(preset.quantity);
    setCodeFormat(preset.codeFormat);
    setCodeLength(preset.codeLength);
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
        setRouterIps(routers.length === 1 ? [routers[0].ip] : []);
      }
      return;
    }
    if (routersTouchedManually) {
      // Keep their pick, but only routers this package may sell on.
      const allowed = new Set(pickableRoutersForPackage(pkg, routers).map((r) => r.ip));
      if (allowed.size > 0) setRouterIps((current) => current.filter((ip) => allowed.has(ip)));
      return;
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
      codeLength,
      prefix: prefix.slice(0, 1),
      note: sendNotification && notifyPhone ? `Notify: ${notifyPhone}` : "",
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

    if (batch && saveAsPreset && presetName.trim()) {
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

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-4 flex items-center gap-1.5 text-xs text-faint">
        <Link href="/dashboards/vouchers" className="hover:text-ink">
          Vouchers
        </Link>
        <ChevronRight size={12} />
        <span className="text-ink-2">Create</span>
      </div>

      <h1 className="mb-6 text-3xl font-black text-ink md:text-4xl">
        Generate Vouchers
      </h1>

      <ConnectedAgentBanner />

      <form className="space-y-6 rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        {canCustom && <VoucherSourceToggle mode={source} onMode={setSource} />}
        {source === "custom" && <CustomLimitsFields
            value={custom}
            onChange={(next) => {
              setCustom(next);
              if (next.free) setQuantity((q) => capFreeQuantity(resolveVoucherQuantity(q), true));
            }}
          />}

        {source === "package" && packageName && (
          <div data-testid="voucher-devices-prune" className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-ink-2">Devices per voucher</span>
              <input
                type="number"
                min={1}
                max={50}
                data-testid="voucher-devices"
                value={devices}
                onChange={(event) => setDevices(Math.max(1, Math.min(50, Math.floor(Number(event.target.value) || 1))))}
                className="h-10 w-24 rounded-lg border border-line-strong bg-surface px-2 text-center text-sm outline-none focus:border-focus"
              />
              <span className="mt-1 block text-xs text-faint">
                How many phones can use one voucher at the same time. The package sets {selectedPackage?.devices ?? 1}.
              </span>
            </label>
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-ink-2">
                <input
                  type="checkbox"
                  data-testid="voucher-prune-on"
                  checked={pruneOn}
                  onChange={(event) => setPruneOn(event.target.checked)}
                  className="h-4 w-4 accent-focus"
                />
                Prune these vouchers
              </label>
              {pruneOn && (
                <label className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-2">
                  after
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    data-testid="voucher-prune-days"
                    value={pruneDays}
                    onChange={(event) => setPruneDays(Math.max(1, Math.min(3650, Math.floor(Number(event.target.value) || 1))))}
                    className="h-10 w-20 rounded-lg border border-line-strong bg-surface px-2 text-center text-sm outline-none focus:border-focus"
                  />
                  days from first login
                </label>
              )}
              <span className="mt-1 block text-xs text-faint">
                {selectedPackage?.pruneEnabled
                  ? "On for this package. "
                  : "Off for this package. "}
                When on, a voucher is cleared as soon as its days or data run out, or this period passes.
              </span>
            </div>
          </div>
        )}



        <div className="grid gap-6 sm:grid-cols-2">
          {source === "package" && (
          <label className="block">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink-2">
                Package <span className="text-red-500">*</span>
              </span>
              {!isLockedToDefaultPackage && (
                <Link
                  href="/dashboards/packages/create"
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline"
                >
                  <Plus size={12} />
                  Create Package
                </Link>
              )}
            </div>
            {packages.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-sm">
                <p className="font-semibold text-amber-800">You haven&apos;t created a package yet.</p>
                <p className="mt-1 text-xs text-amber-700">
                  Vouchers are sold from a package, so create one first using the link above — its
                  site/router will then auto-fill here every time.
                </p>
              </div>
            ) : isLockedToDefaultPackage ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-emerald-300 bg-surface px-4 py-3">
                <span className="text-sm font-bold text-emerald-800">{packageName}</span>
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  Your default package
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
                {selectedPackage ? (
                  <span className="mt-1 block text-xs text-emerald-700">
                    {lockedRouters.length > 0
                      ? `Locked to ${lockedNames}: these vouchers go on ${lockedRouters.length === 1 ? "that router" : "those routers"}.`
                      : isUniversal
                      ? "Universal package: it works on any router. Choose the router below."
                      : `Router${selectedPackage.routerIps.length === 1 ? "" : "s"} auto-filled below from this package${selectedPackageSite ? ` (${selectedPackageSite.name})` : ""}.`}
                  </span>
                ) : (
                  <span className="mt-1 block text-xs text-faint">
                    Select a package for this voucher.
                  </span>
                )}
              </>
            )}
          </label>
          )}

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Number of Vouchers <span className="text-red-500">*</span>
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
                : `Default ${VOUCHER_BATCH_DEFAULT} if empty. Up to ${VOUCHER_BATCH_MAX} per batch.`}
            </span>
          </label>


          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Voucher Code Length <span className="text-red-500">*</span>
            </span>
            <select
              value={codeLength}
              onChange={(event) => setCodeLength(Number(event.target.value))}
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            >
              {Array.from({ length: 5 }, (_, i) => i + 4).map((len) => (
                <option key={len} value={len}>
                  {len} characters
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-faint">
              Between 4–8 characters (includes prefix).
            </span>
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Voucher Code Format <span className="text-red-500">*</span>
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

          <label className="flex items-start justify-between gap-3 rounded-xl border border-line-soft bg-surface px-4 py-3">
            <div>
              <span className="text-sm font-semibold text-ink-2">
                Giveaway
              </span>
              <p className="text-xs text-faint">
                Mark as giveaway (not counted as revenue).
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

        </div>

        <div className="block" data-testid="voucher-router-picker">
          <span className="mb-2 block text-sm font-semibold text-ink-2">
            Site &amp; Router <span className="text-red-500">*</span>
          </span>

          {pickable.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-3 text-sm text-faint">
              No router available yet — add one first.
            </p>
          ) : lockedRouters.length > 0 ? (
            <div data-testid="router-locked" className="rounded-xl border border-line bg-surface p-3 text-sm text-ink-2">
              Locked by the package: <span className="font-semibold text-ink">{lockedNames}</span>
            </div>
          ) : onlyOneRouter ? (
            <div data-testid="router-auto" className="rounded-xl border border-line bg-surface p-3 text-sm text-ink-2">
              Router selected automatically:{" "}
              <span className="font-semibold text-ink">{pickable[0].name.split(" (")[0]}</span>
              {groups[0] && groups[0].key !== "__none__" && <span className="text-muted"> · {groups[0].name}</span>}
              <p className="mt-1 text-xs text-faint">Only one router is available here, so there is nothing to choose.</p>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
              {groups.length > 1 && (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-muted">Site</span>
                  <select
                    data-testid="voucher-site"
                    value={activeKey}
                    onChange={(event) => chooseSite(event.target.value)}
                    className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
                  >
                    {groups.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.name} ({g.groupRouters.length} router{g.groupRouters.length === 1 ? "" : "s"})
                      </option>
                    ))}
                    <option value="__all__">All sites (every router)</option>
                  </select>
                </label>
              )}

              {activeKey === "__all__" ? (
                <p data-testid="router-all" className="text-sm text-ink-2">
                  These vouchers will work on <span className="font-semibold text-ink">all {pickable.length} routers</span>.
                </p>
              ) : activeGroup && activeGroup.groupRouters.length === 1 ? (
                <p data-testid="router-auto" className="text-sm text-ink-2">
                  Router selected automatically:{" "}
                  <span className="font-semibold text-ink">{activeGroup.groupRouters[0].name.split(" (")[0]}</span>
                  <span className="block text-xs text-faint">{activeGroup.name} has only this router.</span>
                </p>
              ) : activeGroup ? (
                <div data-testid="router-choose">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-2">
                      <Building2 size={12} />
                      {activeGroup.name} · choose router
                    </span>
                    <button
                      type="button"
                      data-testid="select-site-routers"
                      onClick={() => toggleSite(activeGroup.groupRouters.map((r) => r.ip))}
                      className="text-[11px] font-semibold text-ink hover:underline"
                    >
                      {activeGroup.groupRouters.every((r) => routerIps.includes(r.ip)) ? "Unselect all" : "Select all in this site"}
                    </button>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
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
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
          {routerIps.length === 0 && pickable.length > 0 && (
            <span data-testid="router-required" className="mt-1 block text-xs text-red-600">Select at least one router.</span>
          )}
        </div>

        {!portalLogin.ok && <p className="text-sm font-semibold text-red-600">{portalLogin.message}</p>}

        <div className="grid gap-6 sm:grid-cols-2" data-testid="batch-extras">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Voucher Prefix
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

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Batch Reference
            </span>
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Auto-generated if empty"
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
            <span className="mt-1 block text-xs text-faint">
              Optional custom batch reference (e.g., &quot;Ben-Week1&quot;).
            </span>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">

          <label className="flex items-start justify-between gap-3 rounded-xl border border-line-soft bg-surface px-4 py-3">
            <div>
              <span className="text-sm font-semibold text-ink-2">
                Send Notification
              </span>
              <p className="text-xs text-faint">
                Send this voucher via SMS or WhatsApp.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSendNotification((current) => !current)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                sendNotification ? "bg-emerald-500" : "bg-line"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                  sendNotification ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </label>
        </div>

        {sendNotification && (
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Recipient phone number
            </span>
            <input
              value={notifyPhone}
              onChange={(event) => setNotifyPhone(event.target.value)}
              placeholder="e.g. 024 123 4567"
              className="h-11 w-full max-w-xs rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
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

        <div className="flex flex-wrap gap-3 border-t border-line-soft pt-6">
          <button
            type="submit"
            onClick={handleCreate}
            disabled={routerIps.length === 0 || !portalLogin.ok || !sourceReady || trialLeft === 0}
            className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white  hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create
          </button>
          <button
            type="button"
            onClick={handleCreateAndCreateAnother}
            disabled={routerIps.length === 0 || !portalLogin.ok || !sourceReady || trialLeft === 0}
            className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create &amp; create another
          </button>
          <Link
            href="/dashboards/vouchers"
            className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
          >
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}
