"use client";

// The Trash: deleted packages (with their vouchers), and deleted / admin-expired vouchers and batches. Everything stays here for at most
// 7 days from the day it was deleted, then the package and its vouchers are removed for good (a voucher
// a customer is still using is kept until their time runs out).

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, RotateCcw, Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { packageVoucherUsage } from "../context/usePackageTrash";
import { PACKAGE_RESTORE_MS, type DeletedPackage, type VoucherTrashEntry } from "../shared/types";

function timeLeft(ms: number) {
  if (ms <= 0) return "removing soon";
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
  if (hours >= 1) return `${hours}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

function howDeleted(entry: DeletedPackage) {
  if (entry.orphan) return "Deleted before the Trash existed. Its vouchers no longer work.";
  if (entry.keepCustomers) return "Package only. Customers on it keep their time; vouchers already sold still work.";
  return "Package and its vouchers. Those vouchers stopped working.";
}

function voucherHow(entry: VoucherTrashEntry) {
  if (entry.kind === "expired") return "Marked expired. Restore puts them back with the status they had.";
  if (entry.kind === "batch" && entry.unlinkedCodes) return "Batch record only; its vouchers were kept. Restore links them back.";
  if (entry.kind === "batch") return "Batch and its vouchers. Those vouchers stopped working.";
  return "Deleted voucher. It stopped working.";
}

const STATUS_STYLE: Record<string, string> = {
  Used: "bg-emerald-100 text-emerald-700",
  Available: "bg-blue-100 text-blue-700",
  Expired: "bg-slate-100 text-slate-600",
};

export function TrashView() {
  const { deletedPackages, restoreDeletedPackage, purgeDeletedPackage, vouchers, voucherTrash, restoreVoucherTrash, purgeVoucherTrash } =
    useDashboard();
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  // Ticked items: "p:<package id>" or "v:<trash entry id>".
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // A clock that ticks each minute so "time left" counts down.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const entries = [...deletedPackages].sort((a, b) => b.deletedAtMs - a.deletedAtMs);
  const voucherEntries = [...voucherTrash].sort((a, b) => b.trashedAtMs - a.trashedAtMs);

  const allKeys = [...entries.map((e) => `p:${e.pkg.id}`), ...voucherEntries.map((e) => `v:${e.id}`)];
  // Only count ticks on items that are still in the Trash.
  const selected = allKeys.filter((k) => picked.has(k));
  const allPicked = allKeys.length > 0 && selected.length === allKeys.length;
  const toggle = (key: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const pickedPackages = selected.filter((k) => k.startsWith("p:")).map((k) => k.slice(2));
  const pickedVouchers = selected.filter((k) => k.startsWith("v:")).map((k) => k.slice(2));
  function bulkRestore() {
    if (pickedPackages.length) restoreDeletedPackage(pickedPackages);
    if (pickedVouchers.length) restoreVoucherTrash(pickedVouchers);
    setPicked(new Set());
  }
  function bulkDelete() {
    if (pickedPackages.length) purgeDeletedPackage(pickedPackages);
    if (pickedVouchers.length) purgeVoucherTrash(pickedVouchers);
    setPicked(new Set());
    setConfirmBulkDelete(false);
  }
  const tick = (key: string, label: string) => (
    <input
      type="checkbox"
      data-testid="trash-pick"
      aria-label={`Select ${label}`}
      checked={picked.has(key)}
      onChange={() => toggle(key)}
      className="h-4 w-4 shrink-0 accent-[#1a1a1a]"
    />
  );

  return (
    <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="border-b border-[#e6e6e6] px-5 py-4">
        <h1 className="text-lg font-bold text-[#1a1a1a]">Trash</h1>
        <p className="text-sm text-[#737373]">
          Deleted packages, vouchers and batches stay here for 7 days, then they are removed for good. Restore brings them back exactly as they were.
        </p>
      </div>

      {allKeys.length > 0 && (
        <div data-testid="trash-bulk-bar" className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-[#e6e6e6] bg-white px-5 py-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-[#525252]">
            <input
              type="checkbox"
              data-testid="trash-pick-all"
              checked={allPicked}
              onChange={() => setPicked(allPicked ? new Set() : new Set(allKeys))}
              className="h-4 w-4 accent-[#1a1a1a]"
            />
            {selected.length > 0 ? `${selected.length} selected` : "Select all"}
          </label>
          {selected.length > 0 && (
            <span className="ml-auto flex flex-wrap items-center gap-2">
              {confirmBulkDelete ? (
                <>
                  <span className="text-xs text-red-600">
                    Delete {selected.length} item{selected.length === 1 ? "" : "s"} for good? This can&apos;t be undone.
                  </span>
                  <button
                    type="button"
                    data-testid="trash-bulk-delete-yes"
                    onClick={bulkDelete}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Yes, delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="rounded-lg border border-[#e6e6e6] bg-white px-3 py-1.5 text-xs font-semibold text-[#525252]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="trash-bulk-restore"
                    onClick={bulkRestore}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    <RotateCcw size={13} />
                    Restore selected
                  </button>
                  <button
                    type="button"
                    data-testid="trash-bulk-delete"
                    onClick={() => setConfirmBulkDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={13} />
                    Delete selected forever
                  </button>
                  <button
                    type="button"
                    onClick={() => setPicked(new Set())}
                    className="px-2 py-1.5 text-xs font-semibold text-[#737373] hover:underline"
                  >
                    Clear
                  </button>
                </>
              )}
            </span>
          )}
        </div>
      )}

      {entries.length === 0 && voucherEntries.length === 0 && (
        <p className="px-5 py-10 text-center text-sm text-[#a3a3a3]">The Trash is empty.</p>
      )}

      {entries.length > 0 && <h2 className="bg-[#fafafa] px-5 py-2 text-xs font-bold uppercase tracking-wide text-[#737373]">Packages</h2>}
      <ul>
        {entries.map((entry) => {
          const id = entry.pkg.id;
          const own = vouchers.filter((v) => v.packageName === entry.pkg.name);
          const inUse = packageVoucherUsage(vouchers, [entry.pkg.name], now).inUse.length;
          const left = entry.deletedAtMs + PACKAGE_RESTORE_MS - now;
          const finishing = left <= 0 && entry.keepCustomers && inUse > 0;
          const canRestore = !entry.orphan && left > 0;
          const canPurge = !(entry.keepCustomers && inUse > 0);
          return (
            <li key={id} className="border-t border-[#f4f4f4] px-5 py-4 first:border-t-0">
              <div className="flex flex-wrap items-center gap-3">
                {tick(`p:${id}`, entry.pkg.name)}
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">{entry.pkg.name}</span>
                <span className="text-xs text-[#525252]">
                  {entry.orphan ? "Found" : "Deleted"} {new Date(entry.deletedAtMs).toLocaleString()}
                </span>
                <span className="text-xs font-semibold text-amber-700">
                  {finishing ? `kept until ${inUse} customer${inUse === 1 ? "" : "s"} finish` : timeLeft(left)}
                </span>
                <span className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => restoreDeletedPackage(id)}
                    disabled={!canRestore}
                    title={entry.orphan ? "Its details are gone; create the package again instead" : "Bring the package back"}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RotateCcw size={13} />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => purgeDeletedPackage(id)}
                    disabled={!canPurge}
                    title={canPurge ? "Delete the package and its vouchers now" : "Customers kept on it still have time left"}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 size={13} />
                    Delete forever
                  </button>
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[#737373]">{howDeleted(entry)}</p>

              <button
                type="button"
                onClick={() => setOpen((o) => ({ ...o, [id]: !o[id] }))}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1a1a1a] hover:underline"
                aria-expanded={!!open[id]}
              >
                {open[id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {own.length} voucher{own.length === 1 ? "" : "s"}
                {inUse > 0 ? ` · ${inUse} in use` : ""}
              </button>
              {open[id] && own.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {own.map((v) => (
                    <span key={v.code} className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold ${STATUS_STYLE[v.status] ?? "bg-slate-100 text-slate-600"}`} title={v.status}>
                      {v.code}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {voucherEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-[#e6e6e6] bg-[#fafafa] px-5 py-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#737373]">Vouchers &amp; batches</h2>
          <span className="ml-auto flex items-center gap-2">
            {confirmEmpty ? (
              <>
                <span className="text-xs text-red-600">Delete all {voucherEntries.length} for good? This can&apos;t be undone.</span>
                <button
                  type="button"
                  onClick={() => {
                    purgeVoucherTrash(voucherEntries.map((e) => e.id));
                    setConfirmEmpty(false);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Yes, delete all
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="rounded-lg border border-[#e6e6e6] bg-white px-3 py-1.5 text-xs font-semibold text-[#525252]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEmpty(true)}
                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                Empty vouchers Trash
              </button>
            )}
          </span>
        </div>
      )}
      <ul>
        {voucherEntries.map((entry) => {
          const left = entry.trashedAtMs + PACKAGE_RESTORE_MS - now;
          const count = entry.unlinkedCodes ? entry.unlinkedCodes.length : entry.vouchers.length;
          return (
            <li key={entry.id} className="border-t border-[#f4f4f4] px-5 py-4">
              <div className="flex flex-wrap items-center gap-3">
                {tick(`v:${entry.id}`, entry.label)}
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">{entry.label}</span>
                <span className="text-xs text-[#525252]">Deleted {new Date(entry.trashedAtMs).toLocaleString()}</span>
                <span className="text-xs font-semibold text-amber-700">{timeLeft(left)}</span>
                <span className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => restoreVoucherTrash(entry.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    <RotateCcw size={13} />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => purgeVoucherTrash([entry.id])}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={13} />
                    Delete forever
                  </button>
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[#737373]">
                {voucherHow(entry)} {count} voucher{count === 1 ? "" : "s"}.
              </p>
              {entry.vouchers.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setOpen((o) => ({ ...o, [entry.id]: !o[entry.id] }))}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1a1a1a] hover:underline"
                    aria-expanded={!!open[entry.id]}
                  >
                    {open[entry.id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    Show codes
                  </button>
                  {open[entry.id] && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {entry.vouchers.map((v) => (
                        <span
                          key={v.code}
                          className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold ${STATUS_STYLE[v.status] ?? "bg-slate-100 text-slate-600"}`}
                          title={v.status}
                        >
                          {v.code}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </article>
  );
}
