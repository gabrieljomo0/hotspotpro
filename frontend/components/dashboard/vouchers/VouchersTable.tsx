"use client";

// The main vouchers table: search, checkboxes for selecting multiple
// vouchers, bulk actions (copy codes, delete), and per-voucher actions via
// a dropdown menu (copy, view the user who redeemed it, delete).

import Link from "next/link";
import { useState } from "react";
import { BarChart3, Check, Copy, Download, MoreVertical, Search, Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";
import { DropdownMenuPortal } from "../shared/DropdownMenuPortal";
import { ActiveUserActionsMenu, voucherUsageHref } from "../active-users/ActiveUserActionsMenu";
import { getUserId } from "../active-users/userLinks";

type VoucherBulkAction =
  | "extend"
  | "topup"
  | "resend-sms"
  | "expire"
  | "export"
  | "copy"
  | "delete";

const VOUCHER_BULK_ACTIONS: Array<{ key: VoucherBulkAction; label: string }> = [
  { key: "extend", label: "Extend time by…" },
  { key: "topup", label: "Top up data by…" },
  { key: "resend-sms", label: "Resend voucher SMS" },
  { key: "expire", label: "Mark as expired" },
  { key: "export", label: "Export selected (CSV)" },
  { key: "copy", label: "Copy codes" },
  { key: "delete", label: "Delete selected" },
];

const EXTEND_UNITS = ["Minutes", "Hours", "Days"];

/** Day and time, e.g. "22 Dec 2026, 14:05". */
function stamp(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
/** When the voucher was sold, for vouchers that have been sold (signed in with). */
function soldWhen(v: Voucher) {
  if (v.status === "Available") return "";
  return v.usedAtMs ? stamp(v.usedAtMs) : v.activatedAtMs ? stamp(v.activatedAtMs) : "";
}

export function VouchersTable({
  vouchers,
  onDelete,
}: {
  vouchers: Voucher[];
  onDelete: (codeOrCodes: string | string[]) => void;
}) {
  const { findAgent, users, showToast, extendUserAccess, topUpUserData, resendVoucherSms, expireVouchers } =
    useDashboard();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [menuRect, setMenuRect] = useState<DOMRect | null>(null);
  const [query, setQuery] = useState("");
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<VoucherBulkAction>("extend");
  const [extendAmount, setExtendAmount] = useState("1");
  const [extendUnit, setExtendUnit] = useState("Hours");
  const [topUpAmount, setTopUpAmount] = useState("1");

  const visibleVouchers = vouchers.filter(
    (v) =>
      !query ||
      v.code.toLowerCase().includes(query.toLowerCase()) ||
      v.packageName.toLowerCase().includes(query.toLowerCase()),
  );

  const allVisibleSelected =
    visibleVouchers.length > 0 &&
    visibleVouchers.every((v) => selectedCodes.includes(v.code));

  function linkedUserIdFor(code: string) {
    const linkedUser = users.find((user) => user.voucherUsername === code);
    return linkedUser ? getUserId(linkedUser) : null;
  }

  function toggleSelectAllVisible() {
    const visibleCodesList = visibleVouchers.map((v) => v.code);
    if (allVisibleSelected) {
      setSelectedCodes((current) =>
        current.filter((code) => !visibleCodesList.includes(code)),
      );
    } else {
      setSelectedCodes((current) => [
        ...new Set([...current, ...visibleCodesList]),
      ]);
    }
  }

  function toggleSelectOne(code: string) {
    setSelectedCodes((current) =>
      current.includes(code)
        ? current.filter((c) => c !== code)
        : [...current, code],
    );
  }

  async function handleBulkCopy() {
    try {
      await navigator.clipboard.writeText(selectedCodes.join("\n"));
      showToast(`${selectedCodes.length} voucher code(s) copied.`);
    } catch {
      // clipboard unavailable
    }
  }

  function handleBulkExport() {
    const rows = vouchers.filter((v) => selectedCodes.includes(v.code));
    const header = "Code,Package,Status,Delivery,Sale Type,Customer,Phone,Generated,Sold,First sign-in";
    const csv = [
      header,
      ...rows.map((v) =>
        [v.code, v.packageName, v.status, v.delivery, v.saleType, v.usedByCustomerId ?? "", v.redeemerPhone ?? "", v.generatedAt, soldWhen(v), v.activatedAtMs ? stamp(v.activatedAtMs) : ""]
          .map((field) => `"${String(field).replace(/"/g, '""')}"`)
          .join(","),
      ),
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vouchers-export-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`${rows.length} voucher(s) exported.`);
  }

  function applyBulkAction() {
    if (selectedCodes.length === 0) return;

    if (bulkAction === "extend") {
      const amount = Number(extendAmount);
      if (!amount || amount <= 0) {
        showToast("Enter a valid amount to extend time by.");
        return;
      }
      const label = `${amount} ${extendUnit}`;
      const targets = selectedCodes.map((code) => linkedUserIdFor(code)).filter((id): id is string => !!id);
      targets.forEach((userId) => extendUserAccess(userId, label));
      const skipped = selectedCodes.length - targets.length;
      showToast(
        `Extended time by ${label} for ${targets.length} voucher(s)${skipped ? ` — ${skipped} skipped (no active session)` : ""}.`,
      );
      setSelectedCodes([]);
      return;
    }

    if (bulkAction === "topup") {
      const amount = Number(topUpAmount);
      if (!amount || amount <= 0) {
        showToast("Enter a valid amount of data to top up by.");
        return;
      }
      const targets = selectedCodes.map((code) => linkedUserIdFor(code)).filter((id): id is string => !!id);
      targets.forEach((userId) => topUpUserData(userId, amount));
      const skipped = selectedCodes.length - targets.length;
      showToast(
        `Topped up ${amount} GB for ${targets.length} voucher(s)${skipped ? ` — ${skipped} skipped (no active session)` : ""}.`,
      );
      setSelectedCodes([]);
      return;
    }

    if (bulkAction === "resend-sms") {
      selectedCodes.forEach((code) => resendVoucherSms(code));
      setSelectedCodes([]);
      return;
    }

    if (bulkAction === "expire") {
      expireVouchers(selectedCodes);
      setSelectedCodes([]);
      return;
    }

    if (bulkAction === "export") {
      handleBulkExport();
      return;
    }

    if (bulkAction === "copy") {
      handleBulkCopy();
      return;
    }

    if (bulkAction === "delete") {
      onDelete(selectedCodes);
      setSelectedCodes([]);
    }
  }

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // clipboard unavailable — code is still visible in the table
    }
  }

  function handleOpenMenu(code: string, event: React.MouseEvent<HTMLElement>) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setMenuRect(rect);
    setOpenMenu((current) => (current === code ? null : code));
  }

  function closeMenu() {
    setOpenMenu(null);
  }

  return (
    <article data-testid="vouchers-table" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h3 className="text-sm font-bold text-ink">
          {vouchers.length} voucher{vouchers.length === 1 ? "" : "s"}
        </h3>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search code or package"
            aria-label="Search vouchers"
            className="h-9 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
          />
        </div>
      </div>

      {selectedCodes.length > 0 && (
        <div data-testid="voucher-bulk-bar" className="flex flex-wrap items-center gap-3 border-b border-line bg-soft/60 px-4 py-2.5">
          <strong className="text-sm text-ink">
            {selectedCodes.length} selected
          </strong>

          <select
            value={bulkAction}
            onChange={(event) => setBulkAction(event.target.value as VoucherBulkAction)}
            className="h-9 rounded-lg border border-line bg-surface px-3 text-xs outline-none focus:border-focus"
          >
            {VOUCHER_BULK_ACTIONS.map((action) => (
              <option key={action.key} value={action.key}>
                {action.label}
              </option>
            ))}
          </select>

          {bulkAction === "extend" && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                value={extendAmount}
                onChange={(event) => setExtendAmount(event.target.value)}
                className="h-9 w-16 rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-focus"
              />
              <select
                value={extendUnit}
                onChange={(event) => setExtendUnit(event.target.value)}
                className="h-9 rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-focus"
              >
                {EXTEND_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
          )}
          {bulkAction === "topup" && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={topUpAmount}
                onChange={(event) => setTopUpAmount(event.target.value)}
                className="h-9 w-16 rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-focus"
              />
              <span className="text-xs font-semibold text-ink-2">GB</span>
            </div>
          )}

          <button
            type="button"
            onClick={applyBulkAction}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
          >
            {bulkAction === "export" && <Download size={13} />}
            {bulkAction === "copy" && <Copy size={13} />}
            {bulkAction === "delete" && <Trash2 size={13} />}
            Apply
          </button>

          <button
            type="button"
            onClick={() => setSelectedCodes([])}
            className="ml-auto text-xs font-semibold text-muted hover:text-ink hover:underline"
          >
            Deselect all
          </button>
        </div>
      )}


      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-soft/50 text-xs text-muted">
            <tr>
              <th className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  aria-label="Select all visible vouchers"
                />
              </th>
              <th className="px-3 py-2.5 font-semibold">Code</th>
              <th className="px-3 py-2.5 font-semibold">Package</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Sold as</th>
              <th className="px-3 py-2.5 font-semibold">Customer</th>
              <th className="px-3 py-2.5 font-semibold">Agent</th>
              <th className="px-3 py-2.5 font-semibold">Created</th>
              <th className="px-3 py-2.5 font-semibold">Sold · first sign-in</th>
              <th className="w-12 px-3 py-2.5" aria-label="Actions" />
            </tr>
          </thead>

          <tbody>
            {visibleVouchers.length === 0 && (
              <tr>
                <td
                  colSpan={10}
                  className="px-5 py-10 text-center text-sm text-faint"
                >
                  No vouchers match this filter.
                </td>
              </tr>
            )}

            {visibleVouchers.map((voucher) => {
              const agent = findAgent(voucher.agentId);
              const linkedUser = users.find(
                (user) => user.voucherUsername === voucher.code,
              );
              const linkedUserId = linkedUser ? getUserId(linkedUser) : null;

              return (
                <tr
                  key={voucher.code}
                  className={`border-t border-line-soft transition hover:bg-soft/40 ${
                    selectedCodes.includes(voucher.code) ? "bg-tint/40" : ""
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedCodes.includes(voucher.code)}
                      onChange={() => toggleSelectOne(voucher.code)}
                      aria-label={`Select ${voucher.code}`}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      {voucher.status !== "Available" ? (
                        <Link
                          href={voucherUsageHref(voucher.code)}
                          data-testid="voucher-details-link"
                          title="See this voucher's details: times, data used, devices and sites visited"
                          className="font-mono font-semibold text-ink hover:underline"
                        >
                          {voucher.code}
                        </Link>
                      ) : (
                        <span className="font-mono font-semibold text-ink">{voucher.code}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(voucher.code)}
                        className="rounded p-1 text-faint hover:bg-soft hover:text-ink"
                        aria-label="Copy voucher code"
                        title="Copy code"
                      >
                        {copiedCode === voucher.code ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      </button>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{voucher.packageName}</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ background: voucher.status === "Available" ? "#16a34a" : voucher.status === "Used" ? "#64748b" : "#dc2626" }}
                      />
                      {voucher.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">
                    {voucher.saleType}
                    {/* "Printed" is just the default for made-in-bulk vouchers, so only show real deliveries (SMS, WhatsApp, Online). */}
                    {voucher.delivery !== "Printed" && <span className="block text-[11px] text-faint">{voucher.delivery}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">
                    {voucher.redeemerPhone ?? (voucher.usedByCustomerId ? <span className="font-mono">{voucher.usedByCustomerId}</span> : "—")}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">{agent?.name ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{voucher.generatedAt}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs" data-testid="voucher-sold-at">
                    {soldWhen(voucher) ? (
                      <>
                        <span className="font-semibold text-ink-2">{soldWhen(voucher)}</span>
                        {voucher.activatedAtMs && voucher.usedAtMs && voucher.activatedAtMs !== voucher.usedAtMs && (
                          <span className="block text-[11px] text-faint">Signed in {stamp(voucher.activatedAtMs)}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={(event) => handleOpenMenu(voucher.code, event)}
                      className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink"
                      aria-label="More actions"
                    >
                      <MoreVertical size={16} />
                    </button>

                    {openMenu === voucher.code && linkedUserId && (
                      <ActiveUserActionsMenu
                        userId={linkedUserId}
                        anchorRect={menuRect}
                        onClose={closeMenu}
                        usageCode={voucher.status !== "Available" ? voucher.code : undefined}
                      />
                    )}

                    {openMenu === voucher.code && !linkedUserId && (
                      <DropdownMenuPortal
                        anchorRect={menuRect}
                        onClose={closeMenu}
                        width={220}
                      >
                        {voucher.status !== "Available" && (
                          <>
                            <Link
                              href={voucherUsageHref(voucher.code)}
                              onClick={closeMenu}
                              className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-soft"
                            >
                              <BarChart3 size={15} />
                              Data &amp; Sites Visited
                            </Link>
                            <div className="my-1 border-t border-line-soft" />
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(voucher.code);
                            closeMenu();
                          }}
                          className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={15} />
                          Delete Voucher
                        </button>
                      </DropdownMenuPortal>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
}
