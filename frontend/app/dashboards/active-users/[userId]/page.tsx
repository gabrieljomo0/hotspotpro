"use client";

import { dateTimeText } from "@/lib/dates";
import { VoucherUsageBar } from "@/components/dashboard/active-users/VoucherUsageBar";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Download, LogOut, RefreshCw, Users } from "lucide-react";

import { saveTable } from "@/lib/pdf";

import { customerIdFor } from "@/components/dashboard/active-users/userLinks";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { ActiveUsersDrawer } from "@/components/dashboard/active-users/ActiveUsersDrawer";
import { AllowOtherPhone } from "@/components/dashboard/active-users/AllowOtherPhone";
import { useLoyaltyStanding } from "@/components/dashboard/shared/loyalty";
import { LoyaltySection } from "@/components/dashboard/active-users/advanced-details/LoyaltySection";
import { useUserRoutes, type UserAction } from "@/components/dashboard/active-users/userRoutes";
import { useVoucherParts, voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import {
  connectionStatus,
  dataUsedPercent,
  formatMb,
  parseDataToMb,
  routerForUser,
  sessionDevice,
  usageSplit,
  endsText,
} from "@/components/dashboard/active-users/sessionInsights";

const STATUS_STYLE: Record<string, string> = {
  Online: "is-on-chip",
  Offline: "is-off-chip",
  Paused: "bg-amber-100 text-amber-700",
  Disconnected: "is-off-chip",
  Blocked: "is-off-chip",
};

function clock(date: Date) {
  return dateTimeText(date);
}

export default function ViewSessionPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = use(params);
  const decodedUserId = decodeURIComponent(userId);
  const { users, findUser, getConnectionState, routers, packages, redeemLoyaltyPoints, loyaltyStrategy, getLoyaltySettingsForBusiness, hotspotPolicySettings } = useDashboard();
  const standing = useLoyaltyStanding();
  const [usersDrawerOpen, setUsersDrawerOpen] = useState(false);
  const routes = useUserRoutes();

  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState<"code" | "password" | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());

  // Auto-refresh re-reads the session every 15 seconds while it's ticked.
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => setUpdatedAt(new Date()), 15000);
    return () => clearInterval(timer);
  }, [autoRefresh]);

  async function copy(kind: "code" | "password", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard blocked — the value is still on screen to copy by hand.
    }
  }

  const user = findUser(decodedUserId);
  const parts = useVoucherParts(user?.voucherUsername);
  if (!user) {
    return <NotFoundCard />;
  }

  const state = getConnectionState(decodedUserId);
  const status = connectionStatus(state);
  const online = status === "Online";
  const router = routerForUser(user, routers);
  const routerName = router ? router.name.split(" (")[0] : null;
  const device = sessionDevice(user);
  const split = usageSplit(user);
  const percent = dataUsedPercent(user);
  const price = packages.find((pkg) => pkg.name === user.package)?.price ?? "—";

  const usedMb = parseDataToMb(user.dataUsed);
  const hasAllowance = /\d/.test(user.dataLeft);
  const allowanceLabel = hasAllowance ? formatMb(usedMb + parseDataToMb(user.dataLeft)) : "Unlimited data";


  const buttons: Array<{ label: string; href: string; className: string }> = [
    { label: "Extend", href: routes.href(decodedUserId, "extend-access"), className: "bg-emerald-600 hover:bg-emerald-700" },
    { label: "Top up", href: routes.href(decodedUserId, "topup-data"), className: "bg-primary hover:bg-primary-hover" },
    { label: "Edit package", href: routes.href(decodedUserId, "change-package"), className: "bg-amber-600 hover:bg-amber-700" },
    { label: "Login details", href: routes.href(decodedUserId, "copy-login"), className: "bg-blue-600 hover:bg-blue-700" },
    { label: state.paused ? "Resume" : "Pause", href: routes.href(decodedUserId, "pause"), className: "bg-slate-700 hover:bg-slate-800" },
    { label: state.disconnected ? "Reconnect" : "Disconnect", href: routes.href(decodedUserId, "disconnect"), className: "bg-amber-600 hover:bg-amber-700" },
    { label: state.blocked ? "Unblock" : "Block", href: routes.href(decodedUserId, "block"), className: "bg-red-700 hover:bg-red-800" },
    { label: "Delete", href: routes.href(decodedUserId, "delete"), className: "bg-red-600 hover:bg-red-700" },
  ].filter((button) => {
    const action = button.href.split("/").pop() as UserAction;
    return routes.can(action) && (action !== "extend-access" || parts.time) && (action !== "topup-data" || parts.data);
  });
  // Data used, devices and the sites this voucher visited.
  buttons.unshift({ label: "Data & sites visited", href: voucherUsageHref(user.voucherUsername), className: "bg-primary hover:bg-[#333333]" });

  // Everything the page showed before this was blended — kept in full.
  const rows: Array<[string, string]> = [
    ["Customer ID", customerIdFor(user, hotspotPolicySettings.customerIdPrefix)],
    ["Phone", user.phone || "Not provided"],
    ["Access Type", user.accessType],
    ["Package / Source", user.package],
    ["Voucher Username", user.voucherUsername],
    ["Voucher Password", user.voucherPassword],
    ["Duration", user.duration],
    ["Time Spent", user.timeSpent],
    ["Time Left", user.timeLeft],
    ["Data Used", user.dataUsed],
    ["Data Left", user.dataLeft],
    ["Expires At", endsText(user.expiresAt)],
    ["Connection Status", status],
  ];


  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink label="Back to Active Users" fallbackHref={routes.isAgent ? routes.listHref : "/dashboards/users"} />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setUsersDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-surface"
          >
            <Users size={15} className="text-ink" />
            Active Users
            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-on-primary">{users.length}</span>
          </button>
          <button
            type="button"
            onClick={() => saveTable(`customer-${user.voucherUsername || decodedUserId}`, `Customer · ${user.voucherUsername}`, [["Detail", ""], ...rows.filter(([label]) => showPassword || label !== "Voucher Password")], routerName ?? "")}
            aria-label="Download as PDF"
            title="Download as PDF"
            data-testid="customer-pdf"
            className="rounded-xl border border-line bg-surface px-3 py-2 text-ink-2 hover:bg-surface"
          >
            <Download size={16} />
          </button>
        </div>
      </div>

      <ActiveUsersDrawer currentUserId={decodedUserId} open={usersDrawerOpen} onClose={() => setUsersDrawerOpen(false)} />

      {/* Header: who/what this session is, and everything you can do to it */}
      <section className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span data-testid="status-badge" className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>
                {status}
              </span>
              {online && (
                <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold is-on-chip">
                  <span className="h-1.5 w-1.5 rounded-full is-on-dot" />
                  Live session
                </span>
              )}
            </div>

            <p className="mt-5 text-xs font-bold uppercase tracking-wide text-faint">
              {user.accessType === "Package" ? "Package login" : "Voucher code"}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-black text-ink">{user.voucherUsername}</h1>
              <button
                type="button"
                onClick={() => copy("code", user.voucherUsername)}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2 hover:bg-surface"
              >
                {copied === "code" ? "Copied" : "Copy code"}
              </button>
            </div>

            <p className="mt-4 text-xs font-bold uppercase tracking-wide text-faint">Password</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span data-testid="password-value" className="font-mono text-base font-bold text-ink">
                {showPassword ? user.voucherPassword : "•".repeat(Math.max(6, (user.voucherPassword ?? "").length))}
              </span>
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                className="text-xs font-semibold text-ink hover:underline"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
              <button
                type="button"
                onClick={() => copy("password", user.voucherPassword ?? "")}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2 hover:bg-surface"
              >
                {copied === "password" ? "Copied" : "Copy password"}
              </button>
            </div>

            <p className="mt-4 text-sm text-muted">
              {user.package} · {user.duration} · {allowanceLabel}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {routerName && (
                <span className="rounded-md bg-soft px-2.5 py-1.5 font-semibold text-ink-2">By {routerName}</span>
              )}
              <span className="rounded-md bg-soft px-2.5 py-1.5 font-semibold text-ink-2">
                {user.phone || "No phone on file"}
              </span>
            </div>
          </div>

          <div className="flex max-w-xl flex-wrap justify-end gap-2" data-testid="session-actions">
            {buttons.map((button) => (
              <Link
                key={button.label}
                href={button.href}
                className={`rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm transition ${button.className}`}
              >
                {button.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Four headline figures */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-faint">Price</p>
          <p className="mt-1 text-2xl font-black text-ink">{localizeAmountString(price)}</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-surface p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-faint">Time</p>
          <p className="mt-1 text-2xl font-black text-ink">{user.duration}</p>
          <p className="mt-1 text-xs text-muted">Expires {endsText(user.expiresAt)}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-surface p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-faint">Data used</p>
          <p className="mt-1 text-2xl font-black text-ink">{user.dataUsed}</p>
          <p className="mt-1 text-xs text-muted">{user.dataLeft} remaining</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-surface p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-faint">Session</p>
          <p className="mt-1 text-2xl font-black text-ink">{user.timeSpent}</p>
          <p className={`mt-1 text-xs font-semibold ${online ? "is-on" : status === "Paused" ? "text-muted" : "is-off"}`}>{online ? "Connected now" : status === "Offline" ? "Wi-Fi off right now" : status}</p>
        </div>
      </section>

      {/* This voucher over its days: green online, red offline, grey still ahead; plus data used. */}
      <VoucherUsageBar code={user.voucherUsername} dataUsedMb={usedMb} />

      {/* Session facts and how much of the data is gone */}
      <section className="rounded-2xl border border-line bg-surface p-6">
        <dl className="divide-y divide-line-soft text-sm">
          {[
            ["Time spent", user.timeSpent],
            ["Time left", user.timeLeft],
            ["Expires", endsText(user.expiresAt)],
            ["Device", `${device.mac} · ${device.ip}`],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between py-3.5">
              <dt className="text-muted">{label}</dt>
              <dd className="font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {percent !== null && (
          <div className="mt-3 border-t border-line-soft pt-4" data-testid="data-bar">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Data</span>
              <span>{percent}%</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-soft">
              <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(2, percent)}%` }} />
            </div>
          </div>
        )}
      </section>

      {/* Live numbers for this session, refreshable */}
      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-6 py-5">
          <div>
            <h2 className="text-base font-bold text-ink">Live usage</h2>
            <p className="text-sm text-muted">Session data for this voucher</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2 font-medium text-ink-2">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(event) => setAutoRefresh(event.target.checked)}
                className="h-4 w-4 accent-focus"
              />
              Auto-refresh
            </label>
            <span data-testid="updated-at" className="text-xs text-faint">
              Updated {clock(updatedAt)}
            </span>
            <button
              type="button"
              onClick={() => setUpdatedAt(new Date())}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover"
            >
              <RefreshCw size={15} />
              Refresh
            </button>
            {routes.can("extend-access") && <AllowOtherPhone code={user.voucherUsername} className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink hover:bg-soft disabled:opacity-50" />}
            {routes.can("disconnect") && (
            <Link
              href={routes.href(decodedUserId, "disconnect")}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700"
            >
              <LogOut size={15} />
              {state.disconnected ? "Reconnect" : "Disconnect"}
            </Link>
            )}
          </div>
        </div>

        <div className="grid gap-3 p-6 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: "MAC address", value: device.mac, mono: true },
            { label: "IP address", value: device.ip, mono: true },
            { label: "Remaining", value: hasAllowance ? `${user.dataLeft} data left` : "Unlimited data", accent: true },
            { label: "Uptime", value: user.timeSpent },
            { label: "Downloaded", value: split.downMb === null ? "Waiting for router" : formatMb(split.downMb) },
            { label: "Uploaded", value: split.upMb === null ? "Waiting for router" : formatMb(split.upMb) },
            { label: "Total usage", value: formatMb(split.totalMb) },
          ].map((cell) => (
            <div key={cell.label} className="rounded-xl bg-soft-2 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-faint">{cell.label}</p>
              <p
                className={`mt-1 text-sm font-semibold ${cell.accent ? "text-ink" : "text-ink"} ${
                  cell.mono ? "font-mono" : ""
                }`}
              >
                {cell.value}
              </p>
            </div>
          ))}
          <div className="rounded-xl bg-soft-2 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-faint">Connection</p>
            <span className={`mt-1.5 inline-block rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>
              {status}
            </span>
          </div>
        </div>

        <div className="border-t border-line-soft px-6 py-5">
          <h3 className="text-sm font-bold text-ink">Connected devices</h3>
          <p className="text-xs text-muted">Per-device session usage</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft bg-soft-2 p-4" data-testid="device-row">
            <div>
              <p className={`font-semibold ${online ? "is-on" : status === "Paused" ? "text-ink" : "is-off"}`}>{online ? "Connected now" : status === "Offline" ? "Wi-Fi off right now" : status}</p>
              <p className="mt-0.5 font-mono text-xs text-faint">
                {device.mac} · {device.ip}
              </p>
              <p className="mt-0.5 text-xs text-muted">Uptime {user.timeSpent}</p>
            </div>
            <div className="text-right">
              <p className="font-bold text-ink">{formatMb(split.totalMb)}</p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-faint">
                <ArrowDown size={11} />
                {split.downMb === null ? "—" : formatMb(split.downMb)} · <ArrowUp size={11} />
                {split.upMb === null ? "—" : formatMb(split.upMb)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* The original details list, unchanged */}
      <section className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="text-base font-bold text-ink">All session details</h2>
        <p className="mb-4 text-sm text-muted">Full connection and package details for this user.</p>
        <div className="space-y-3" data-testid="all-details">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-4 rounded-xl border border-line-soft px-4 py-3"
            >
              <span className="text-xs text-muted">{label}</span>
              <span className="text-right text-sm font-semibold text-ink">{value}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Advanced details — now part of this same page */}
      <section data-testid="advanced-details" className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="mb-4 text-base font-bold text-ink">Loyalty</h2>
        <LoyaltySection
          standing={standing(decodedUserId)}
          onRedeem={() => redeemLoyaltyPoints(decodedUserId)}
        />
      </section>
    </div>
  );
}
