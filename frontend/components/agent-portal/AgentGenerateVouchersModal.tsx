"use client";

// The agent's version of "Generate Vouchers": pick a package, say how many,
// done. An agent belongs to one router/site — set by admin — so there is no
// router or site to choose, and every technical setting (code format,
// length, login type, prefix, reference) uses sensible defaults. The full
// form stays with the admin.
//
// "Create Package" only appears if admin has allowed the agent to create
// packages; otherwise they work with what they were given.

import { useRouterLocks } from "@/components/dashboard/shared/useAccess";
import { CodeFormatOptions } from "@/components/dashboard/vouchers/CodeFormatOptions";
import { sym, localizeAmountString } from "@/components/dashboard/shared/currency";
import { agentPriceFor } from "@/lib/agentPricing";
import { policyForAgent } from "@/components/dashboard/agents/portalRules";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { X, Sparkles, Wallet, Plus, Router as RouterIcon, ShieldAlert } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { REQUIRE_COMPLETE_PROFILE_FOR_VOUCHERS, creatorPackageNames, getSellablePackages, isAgentProfileComplete, missingProfileFields } from "@/components/dashboard/agents/agentPackages";
import { sellingRouterIps } from "@/components/dashboard/agents/agentOwns";
import { BATCH_NAME_MAX } from "@/components/dashboard/vouchers/batchName";
import { settingsOf, validateCustomCredentials } from "@/components/dashboard/agents/agentSettings";
import type {
  AgentProfile,
  VoucherCodeFormat,
  VoucherCountFrom,
  VoucherLimitBy,
} from "@/components/dashboard/shared/types";
import { PackageLimitsSummary } from "@/components/dashboard/vouchers/VoucherSource";
import { loginMethodForRouterIps, loginMethodLabel } from "@/components/dashboard/vouchers/voucherLoginFromPortal";
import {
  VOUCHER_BATCH_DEFAULT,
  VOUCHER_BATCH_MAX,
  parseVoucherQuantityInput,
  resolveVoucherQuantity,
} from "@/components/dashboard/vouchers/voucherQuantity";

export function AgentGenerateVouchersModal({
  open,
  agent,
  onClose,
  onGenerated,
}: {
  open: boolean;
  agent: AgentProfile;
  onClose: () => void;
  onGenerated: (batchId: string) => void;
}) {
  const { packages, routers: physicalRouters, cloudGateways, vouchers, generateVoucherBatch, getMaxAffordableVouchers, getCaptivePortalConfig, hotspotPolicySettings: businessPolicy } = useDashboard();
  // An agent can sell on a router or on a virtual gateway.
  const routers = [...physicalRouters, ...cloudGateways];
  // Their own Portal & reselling rules when set on their page, otherwise the business's.
  const hotspotPolicySettings = policyForAgent(agent, businessPolicy);

  const [chosenPackage, setChosenPackage] = useState("");
  const [batchName, setBatchName] = useState("");
  const [limitBy, setLimitBy] = useState<VoucherLimitBy>("both");
  const [countFrom, setCountFrom] = useState<VoucherCountFrom>("signin");
  const [quantity, setQuantity] = useState<number | "">(VOUCHER_BATCH_DEFAULT);
  const [codeFormat, setCodeFormat] = useState<VoucherCodeFormat>("lowercase");
  // Optional, and only for a single voucher — see "canCustomize" below.
  const [customCode, setCustomCode] = useState("");
  const [customPassword, setCustomPassword] = useState("");
  const isUnpaid = useRouterLocks();

  if (!open) return null;

  // The post-approval verification gate — being Active only means admin
  // approved the application. Selling still needs everything below filled
  // in, whether that happened at application time or later on their own.
  if (REQUIRE_COMPLETE_PROFILE_FOR_VOUCHERS && !isAgentProfileComplete(agent)) {
    return (
      <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
        <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={onClose} />
        <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-line-soft px-6 py-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-soft text-ink">
                <ShieldAlert size={18} />
              </div>
              <h2 className="text-base font-bold text-ink">Finish Your Profile First</h2>
            </div>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-soft-2">
              <X size={18} />
            </button>
          </div>
          <div className="space-y-4 px-6 py-6">
            <p className="text-sm text-ink-2">
              Before you can generate or sell vouchers, finish the verification items below on your profile page.
            </p>
            <ul className="space-y-1.5">
              {missingProfileFields(agent).map((field) => (
                <li key={field} className="rounded-lg bg-soft px-3 py-2 text-xs font-semibold text-ink">
                  {field}
                </li>
              ))}
            </ul>
            <Link
              href={`/agent-portal/${agent.id}/profile`}
              onClick={onClose}
              className="block w-full rounded-xl bg-primary px-5 py-3 text-center text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              Complete My Profile
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sellable = getSellablePackages(packages, agent);
  // A "voucher creator" agent is locked to the package admin picked for them.
  const onlyPackages = creatorPackageNames(agent);
  const lockedPackage = onlyPackages && onlyPackages.length === 1 ? onlyPackages[0] : null;
  const packageName = lockedPackage ?? (sellable.some((p) => p.name === chosenPackage) ? chosenPackage : sellable[0]?.name ?? "");
  const selected = packages.find((p) => p.name === packageName);

  const canCreatePackage = agent.permissions["packages.create"] === "Allowed";
  const [routerIp = null, ...otherIps] = sellingRouterIps(agent, routers);
  const router = routers.find((r) => r.ip === routerIp);
  const routerName = router ? router.name.split(" (")[0] : null;

  const maxAffordable =
    packageName && agent.requiresWalletFunding ? getMaxAffordableVouchers(agent.id, packageName) : null;
  const resolvedQuantity = resolveVoucherQuantity(quantity);
  const overWallet = maxAffordable !== null && resolvedQuantity > maxAffordable;
  // Reselling agents (paying from their wallet) buy within the main hotspot settings' per-purchase range.
  const reselling = agent.requiresWalletFunding && hotspotPolicySettings.agentResellingEnabled;
  const minQty = reselling ? Math.max(1, hotspotPolicySettings.voucherMinQuantity || 1) : 1;
  const maxQty = reselling ? Math.min(VOUCHER_BATCH_MAX, Math.max(minQty, hotspotPolicySettings.voucherMaxQuantity || VOUCHER_BATCH_MAX)) : VOUCHER_BATCH_MAX;
  const quantityValid = resolvedQuantity >= minQty && resolvedQuantity <= maxQty;

  const unpaid = isUnpaid(routerIp ?? "");
  const blocker =
    unpaid
      ? "This router is switched off for now, so no vouchers can be made for it. Ask your admin."
      : routerIp === null
      ? "You have no working router yet. Ask your admin to give you one."
      : !packageName
        ? null
        : reselling && !quantityValid
          ? `Buy between ${minQty} and ${maxQty} vouchers at a time.`
          : overWallet
          ? maxAffordable === 0
            ? "Your wallet doesn't cover this package. Top up to continue."
            : `Your wallet only covers ${maxAffordable} of this package. Lower the quantity or top up.`
          : null;

  // Agents may set their own username/password for ONE voucher, but only if
  // the organization has allowed it (on their Settings tab).
  const agentSettings = settingsOf(agent);
  const canCustomize = agentSettings.allowCustomVoucherCredentials && resolvedQuantity === 1;
  const customCheck = canCustomize
    ? validateCustomCredentials(customCode, customPassword, vouchers.map((voucher) => voucher.code))
    : ({ ok: true } as const);

  const portalLogin = routerIp
    ? loginMethodForRouterIps([routerIp], getCaptivePortalConfig)
    : ({ ok: false, message: "No router assigned." } as const);
  // One batch has one kind of login: other routers take part when theirs is the same.
  const routerIps = [routerIp, ...otherIps].filter((ip): ip is string => ip !== null && portalLogin.ok && !isUnpaid(ip) && loginMethodForRouterIps([routerIp ?? ip, ip], getCaptivePortalConfig).ok);
  const loginMethod = portalLogin.ok ? portalLogin.loginMethod : "code";
  const canSubmit =
    !!packageName && quantityValid && routerIp !== null && !unpaid && !overWallet && customCheck.ok && portalLogin.ok;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || routerIp === null || !portalLogin.ok) return;

    const batch = generateVoucherBatch({
      packageName,
      reference: batchName,
      quantity: resolvedQuantity,
      codeFormat,
      codeLength: 6,
      prefix: "",
      note: "",
      isGiveaway: false,
      routerIps,
      assignedAgentIds: [],
      loginMethod,
      limitBy: selected?.limitBy ?? limitBy,
      countFrom: selected?.countFrom ?? countFrom,
      actingAgentId: agent.id,
      agentSide: agent.isDefault === true,
      ...(canCustomize ? { customCode, customPassword } : {}),
    });

    if (batch) {
      setBatchName("");
      setCustomCode("");
      setCustomPassword("");
      onGenerated(batch.id);
    }
  }

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={onClose} />

      <div className="relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line-soft px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Generate Vouchers</h2>
              <p className="text-xs text-muted">Choose a package and how many you need.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-soft-2">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-6">
          {portalLogin.ok && (
            <p className="rounded-xl border border-line bg-soft-2 px-3 py-2 text-xs text-ink-2">
              Login format: <span className="font-bold text-ink">{loginMethodLabel(loginMethod)}</span> (from this router’s captive portal)
            </p>
          )}
          <div className="block">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink-2">
                Package <span className="text-red-500">*</span>
              </span>
              {canCreatePackage && !lockedPackage && (
                <Link
                  href={`/agent-portal/${agent.id}/packages/create`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-ink hover:underline"
                >
                  <Plus size={12} />
                  Create Package
                </Link>
              )}
            </div>

            {lockedPackage ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 bg-surface px-4 py-3">
                <span className="text-sm font-bold text-ink">{lockedPackage}</span>
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-on-primary">
                  Your package
                </span>
              </div>
            ) : sellable.length === 0 ? (
              <div className="rounded-xl border-2 bg-soft px-4 py-3 text-sm">
                <p className="font-semibold text-ink">No packages available to you yet.</p>
                <p className="mt-1 text-xs text-ink">
                  {canCreatePackage
                    ? "Create one using the link above."
                    : "Ask admin to push a package to you — you'll be able to generate from it straight away."}
                </p>
              </div>
            ) : (
              <select
                value={packageName}
                onChange={(event) => setChosenPackage(event.target.value)}
                className="h-11 w-full rounded-xl border-2 border-line-strong bg-surface px-3 text-sm outline-none focus:border-line-strong"
              >
                {sellable.map((pkg) => (
                  <option key={pkg.id} value={pkg.name}>
                    {pkg.name} · {localizeAmountString(pkg.price)}
                    {reselling && agentPriceFor(pkg, hotspotPolicySettings) < (Number(String(pkg.price ?? "").replace(/[^0-9.]/g, "")) || 0)
                      ? ` · you pay ${sym()} ${agentPriceFor(pkg, hotspotPolicySettings).toFixed(2)}`
                      : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

<PackageLimitsSummary pkg={selected} />

          <div className="grid items-start gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Quantity <span className="text-red-500">*</span>
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={VOUCHER_BATCH_MAX}
              value={quantity === "" ? "" : quantity}
              onChange={(event) => setQuantity(parseVoucherQuantityInput(event.target.value))}
              onBlur={() => {
                if (quantity === "") setQuantity(VOUCHER_BATCH_DEFAULT);
                else setQuantity(resolveVoucherQuantity(quantity));
              }}
              className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
            />
            <span className="mt-1 block text-xs text-faint">
              Default {VOUCHER_BATCH_DEFAULT} if empty. Up to {VOUCHER_BATCH_MAX} per batch.
            </span>
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">Batch name</span>
            <input
              value={batchName}
              maxLength={BATCH_NAME_MAX}
              onChange={(event) => setBatchName(event.target.value)}
              placeholder="Made for you if empty"
              data-testid="agent-batch-name"
              className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>
          </div>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-ink-2">
              Code Format <span className="text-red-500">*</span>
            </span>
            <select
              value={codeFormat}
              onChange={(event) => setCodeFormat(event.target.value as VoucherCodeFormat)}
              className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
            >
              <CodeFormatOptions />
            </select>
          </label>

          {agent.requiresWalletFunding && selected && (
            <p className="flex items-start gap-1.5 text-xs font-semibold text-ink">
              <Wallet size={13} className="mt-0.5 shrink-0" />
              {maxAffordable !== null
                ? `Your wallet (${sym()} ${agent.walletBalance.toLocaleString()}) covers up to ${maxAffordable} of this package.`
                : "Your wallet balance limits how many you can generate."}
            </p>
          )}

          {canCustomize && (
            <div className="space-y-3 rounded-xl border-line-soft bg-soft-2 p-4" data-testid="custom-credentials">
              <div>
                <p className="text-sm font-semibold text-ink-2">Custom login (optional)</p>
                <p className="text-xs text-faint">
                  Leave both empty to get an automatic code. Set a password and the voucher logs in with username +
                  password.
                </p>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Username</span>
                <input
                  value={customCode}
                  onChange={(event) => setCustomCode(event.target.value)}
                  aria-label="Custom username"
                  autoComplete="off"
                  className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Password</span>
                <input
                  value={customPassword}
                  onChange={(event) => setCustomPassword(event.target.value)}
                  aria-label="Custom password"
                  autoComplete="off"
                  className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
              {!customCheck.ok && <p className="text-xs font-semibold text-red-600">{customCheck.error}</p>}
            </div>
          )}

          {blocker && <p className="text-xs font-semibold text-red-600">{blocker}</p>}

          {routerName && (
            <p className="flex items-center gap-1.5 text-xs text-faint">
              <RouterIcon size={12} />
              These vouchers will work on{" "}
              {agentSettings.allowViewAssignedRouters ? routers.filter((r) => routerIps.includes(r.ip)).map((r) => r.name).join(", ") || routerName : "your assigned router"}.
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Generate Vouchers
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-soft px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft-2"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
