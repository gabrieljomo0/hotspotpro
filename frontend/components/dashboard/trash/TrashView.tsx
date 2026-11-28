"use client";

// The Trash: deleted packages and the vouchers that belong to them. Everything stays here for at most
// 7 days from the day it was deleted, then the package and its vouchers are removed for good (a voucher
// a customer is still using is kept until their time runs out).

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, RotateCcw, Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { packageVoucherUsage } from "../context/usePackageTrash";
import { PACKAGE_RESTORE_MS, type DeletedPackage } from "../shared/types";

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

const STATUS_STYLE: Record<string, string> = {
  Used: "bg-emerald-100 text-emerald-700",
  Available: "bg-blue-100 text-blue-700",
  Expired: "bg-slate-100 text-slate-600",
};

export function TrashView() {
  const { deletedPackages, restoreDeletedPackage, purgeDeletedPackage, vouchers } = useDashboard();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // A clock that ticks each minute so "time left" counts down.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const entries = [...deletedPackages].sort((a, b) => b.deletedAtMs - a.deletedAtMs);

  return (
    <article className="overflow-hidden rounded-2xl border border-[#e6e6e6] bg-white shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
      <div className="border-b border-[#e6e6e6] px-5 py-4">
        <h1 className="text-lg font-bold text-[#1a1a1a]">Trash</h1>
        <p className="text-sm text-[#737373]">
          Deleted packages and their vouchers stay here for 7 days, then they are removed for good. Restore a package to bring it back.
        </p>
      </div>

      {entries.length === 0 && <p className="px-5 py-10 text-center text-sm text-[#a3a3a3]">The Trash is empty.</p>}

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
    </article>
  );
}
