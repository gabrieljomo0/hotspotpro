"use client";

// The Trash: deleted packages (with their vouchers), and deleted / admin-expired vouchers and batches, in ONE simple list.
// Everything stays here for at most 7 days from the day it was deleted, then it is removed for good (a voucher a
// customer is still using is kept until their time runs out).

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Package as PackageIcon, RotateCcw, Router as RouterIcon, Search, Ticket, Trash2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { packageVoucherUsage } from "../context/usePackageTrash";
import { InfoTip } from "../shared/InfoTip";
import { PACKAGE_RESTORE_MS, type DeletedPackage, type Voucher, type VoucherTrashEntry } from "../shared/types";

function timeLeft(ms: number) {
  if (ms <= 0) return "Removing soon";
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
  if (hours >= 1) return `${hours}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

function packageNote(entry: DeletedPackage) {
  if (entry.orphan) return "Deleted before the Trash existed. Its vouchers no longer work, so it can't be restored.";
  if (entry.keepCustomers) return "Package only. Customers on it keep their time; vouchers already sold still work.";
  return "Package and its vouchers. Those vouchers stopped working. Restore brings both back.";
}

function voucherNote(entry: VoucherTrashEntry) {
  if (entry.kind === "expired") return "Marked expired. Restore puts them back with the status they had.";
  if (entry.kind === "batch" && entry.unlinkedCodes) return "Batch record only; its vouchers were kept. Restore links them back.";
  if (entry.kind === "batch") return "Batch and its vouchers. Those vouchers stopped working. Restore brings both back.";
  return "Deleted voucher(s). They stopped working. Restore makes them work again.";
}

const STATUS_STYLE: Record<string, string> = {
  Used: "bg-emerald-100 text-emerald-700",
  Available: "bg-blue-100 text-blue-700",
  Expired: "bg-slate-100 text-slate-600",
};

type Item = {
  key: string;
  type: "package" | "voucher" | "router";
  name: string;
  kindLabel: string;
  note: string;
  deletedAtMs: number;
  left: number;
  leftLabel: string;
  codes: Voucher[];
  extra: string;
  canRestore: boolean;
  restoreHint: string;
  canPurge: boolean;
  purgeHint: string;
  restore: () => void;
  purge: () => void;
};

type Tab = "all" | "package" | "voucher" | "router";

export function TrashView() {
  const {
    deletedPackages,
    restoreDeletedPackage,
    purgeDeletedPackage,
    vouchers,
    voucherTrash,
    restoreVoucherTrash,
    purgeVoucherTrash,
    routerTrash,
    restoreDeletedRouter,
    purgeDeletedRouter,
  } = useDashboard();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  // Ticked items: "p:<package id>" or "v:<trash entry id>".
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<null | "selected" | "empty">(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // A clock that ticks each minute so "time left" counts down.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const packageItems: Item[] = deletedPackages.map((entry) => {
    const id = entry.pkg.id;
    const own = vouchers.filter((v) => v.packageName === entry.pkg.name);
    const inUse = packageVoucherUsage(vouchers, [entry.pkg.name], now).inUse.length;
    const left = entry.deletedAtMs + PACKAGE_RESTORE_MS - now;
    const finishing = left <= 0 && entry.keepCustomers && inUse > 0;
    const canPurge = !(entry.keepCustomers && inUse > 0);
    return {
      key: `p:${id}`,
      type: "package",
      name: entry.pkg.name,
      kindLabel: "Package",
      note: packageNote(entry),
      deletedAtMs: entry.deletedAtMs,
      left,
      leftLabel: finishing ? `Kept until ${inUse} customer${inUse === 1 ? "" : "s"} finish` : timeLeft(left),
      codes: own,
      extra: `${own.length} voucher${own.length === 1 ? "" : "s"}${inUse > 0 ? ` · ${inUse} in use` : ""}`,
      canRestore: !entry.orphan && left > 0,
      restoreHint: entry.orphan ? "Its details are gone; create the package again instead" : "Bring the package back",
      canPurge,
      purgeHint: canPurge ? "Delete the package and its vouchers now" : "Customers kept on it still have time left",
      restore: () => restoreDeletedPackage(id),
      purge: () => purgeDeletedPackage(id),
    };
  });

  const voucherItems: Item[] = voucherTrash.map((entry) => {
    const left = entry.trashedAtMs + PACKAGE_RESTORE_MS - now;
    const count = entry.unlinkedCodes ? entry.unlinkedCodes.length : entry.vouchers.length;
    return {
      key: `v:${entry.id}`,
      type: "voucher",
      name: entry.label.charAt(0).toUpperCase() + entry.label.slice(1),
      kindLabel: entry.kind === "batch" ? "Batch" : entry.kind === "expired" ? "Expired" : "Voucher",
      note: voucherNote(entry),
      deletedAtMs: entry.trashedAtMs,
      left,
      leftLabel: timeLeft(left),
      codes: entry.vouchers,
      extra: `${count} voucher${count === 1 ? "" : "s"}`,
      canRestore: true,
      restoreHint: "Bring it back",
      canPurge: true,
      purgeHint: "Delete it now",
      restore: () => restoreVoucherTrash(entry.id),
      purge: () => purgeVoucherTrash([entry.id]),
    };
  });

  const routerItems: Item[] = routerTrash.map((entry) => {
    const left = entry.deletedAtMs + PACKAGE_RESTORE_MS - now;
    return {
      key: `r:${entry.id}`,
      type: "router",
      name: entry.router.name.split(" (")[0],
      kindLabel: "Router",
      note: "Deleted router. HotspotPro stopped managing it. Restore puts it back with its settings; it reconnects at its next check-in.",
      deletedAtMs: entry.deletedAtMs,
      left,
      leftLabel: timeLeft(left),
      codes: [],
      extra: entry.router.ip,
      canRestore: true,
      restoreHint: "Bring the router back",
      canPurge: true,
      purgeHint: "Delete it now",
      restore: () => restoreDeletedRouter(entry.id),
      purge: () => purgeDeletedRouter(entry.id),
    };
  });

  const everything = [...packageItems, ...voucherItems, ...routerItems].sort((a, b) => b.deletedAtMs - a.deletedAtMs);
  const q = query.trim().toLowerCase();
  const shown = everything.filter(
    (item) =>
      (tab === "all" || item.type === tab) &&
      (!q || item.name.toLowerCase().includes(q) || item.codes.some((v) => v.code.toLowerCase().includes(q))),
  );

  // Only count ticks on items that are on screen.
  const selected = shown.filter((item) => picked.has(item.key));
  const allPicked = shown.length > 0 && selected.length === shown.length;
  const toggle = (key: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  function idsOf(items: Item[], type: Item["type"]) {
    return items.filter((i) => i.type === type).map((i) => i.key.slice(2));
  }
  function restoreItems(items: Item[]) {
    const ok = items.filter((i) => i.canRestore);
    const p = idsOf(ok, "package");
    const v = idsOf(ok, "voucher");
    const r = idsOf(ok, "router");
    if (p.length) restoreDeletedPackage(p);
    if (v.length) restoreVoucherTrash(v);
    if (r.length) restoreDeletedRouter(r);
    setPicked(new Set());
  }
  function purgeItems(items: Item[]) {
    const ok = items.filter((i) => i.canPurge);
    const p = idsOf(ok, "package");
    const v = idsOf(ok, "voucher");
    const r = idsOf(ok, "router");
    if (p.length) purgeDeletedPackage(p);
    if (v.length) purgeVoucherTrash(v);
    if (r.length) purgeDeletedRouter(r);
    setPicked(new Set());
    setConfirm(null);
  }

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "all", label: "All", count: everything.length },
    { key: "package", label: "Packages", count: packageItems.length },
    { key: "voucher", label: "Vouchers & batches", count: voucherItems.length },
    { key: "router", label: "Routers", count: routerItems.length },
  ];
  const purgeable = everything.filter((i) => i.canPurge);

  return (
    <div className="w-full" data-testid="trash-page">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink">
          Trash
          <InfoTip label="About the Trash">
            Deleted packages, vouchers, batches and routers wait here for 7 days, then they are removed for good. Restore brings them back
            exactly as they were. A package whose customers still have time left is kept until they finish.
          </InfoTip>
        </h1>
        {purgeable.length > 0 && (
          <span className="ml-auto flex items-center gap-2">
            {confirm === "empty" ? (
              <>
                <span className="text-xs text-red-600">Delete all {purgeable.length} for good? This can&apos;t be undone.</span>
                <button
                  type="button"
                  data-testid="trash-empty-yes"
                  onClick={() => purgeItems(purgeable)}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Yes, empty
                </button>
                <button type="button" onClick={() => setConfirm(null)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2">
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="trash-empty"
                onClick={() => setConfirm("empty")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-surface px-3.5 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 size={15} />
                Empty Trash
              </button>
            )}
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {/* Tabs + search */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <div className="flex gap-1 rounded-xl bg-soft p-1" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                data-testid={`trash-tab-${t.key}`}
                onClick={() => setTab(t.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab === t.key ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                {t.label} <span className="tabular-nums text-faint">{t.count}</span>
              </button>
            ))}
          </div>
          <label className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
            <Search size={14} className="text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or code"
              data-testid="trash-search"
              className="w-40 bg-transparent outline-none placeholder:text-faint"
            />
          </label>
        </div>

        {/* Select all / bulk actions */}
        {shown.length > 0 && (
          <div data-testid="trash-bulk-bar" className="flex flex-wrap items-center gap-2 border-b border-line-soft bg-soft/40 px-4 py-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-ink-2">
              <input
                type="checkbox"
                data-testid="trash-pick-all"
                checked={allPicked}
                onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((i) => i.key)))}
                className="h-4 w-4 accent-focus"
              />
              {selected.length > 0 ? `${selected.length} selected` : "Select all"}
            </label>
            {selected.length > 0 && (
              <span className="ml-auto flex flex-wrap items-center gap-2">
                {confirm === "selected" ? (
                  <>
                    <span className="text-xs text-red-600">Delete {selected.length} for good? This can&apos;t be undone.</span>
                    <button
                      type="button"
                      data-testid="trash-bulk-delete-yes"
                      onClick={() => purgeItems(selected)}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Yes, delete
                    </button>
                    <button type="button" onClick={() => setConfirm(null)} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2">
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="trash-bulk-restore"
                      onClick={() => restoreItems(selected)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <RotateCcw size={13} />
                      Restore
                    </button>
                    <button
                      type="button"
                      data-testid="trash-bulk-delete"
                      onClick={() => setConfirm("selected")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-surface px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={13} />
                      Delete forever
                    </button>
                  </>
                )}
              </span>
            )}
          </div>
        )}

        {shown.length === 0 ? (
          <div className="px-5 py-14 text-center" data-testid="trash-empty-state">
            <Trash2 size={28} className="mx-auto text-faint" />
            <p className="mt-2 text-sm font-semibold text-ink">{everything.length === 0 ? "The Trash is empty" : "Nothing matches"}</p>
            <p className="mt-0.5 text-xs text-muted">
              {everything.length === 0 ? "Deleted packages, vouchers, batches and routers show up here for 7 days." : "Try another tab or search."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line-soft">
            {shown.map((item) => {
              const Icon = item.type === "package" ? PackageIcon : item.type === "router" ? RouterIcon : Ticket;
              const soon = item.left < 24 * 3_600_000;
              return (
                <li key={item.key} className="px-4 py-3" data-testid="trash-item">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      data-testid="trash-pick"
                      aria-label={`Select ${item.name}`}
                      checked={picked.has(item.key)}
                      onChange={() => toggle(item.key)}
                      className="h-4 w-4 shrink-0 accent-focus"
                    />
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-soft text-ink-2">
                      <Icon size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
                        <span className="truncate">{item.name}</span>
                        <InfoTip label={`About ${item.name}`}>{item.note}</InfoTip>
                      </p>
                      <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                        <span className="font-semibold text-ink-2">{item.kindLabel}</span>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => setOpen((o) => ({ ...o, [item.key]: !o[item.key] }))}
                          disabled={item.codes.length === 0}
                          aria-expanded={!!open[item.key]}
                          className="inline-flex items-center gap-0.5 hover:text-ink hover:underline disabled:no-underline"
                        >
                          {item.codes.length > 0 && (open[item.key] ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
                          {item.extra}
                        </button>
                        <span>·</span>
                        <span>
                          Deleted{" "}
                          {new Date(item.deletedAtMs).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </p>
                    </div>
                    <span
                      className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:inline ${soon ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700"}`}
                    >
                      {item.leftLabel}
                    </span>
                    <button
                      type="button"
                      onClick={item.restore}
                      disabled={!item.canRestore}
                      title={item.restoreHint}
                      data-testid="trash-restore"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-surface px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <RotateCcw size={13} />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmThen(`Delete ${item.name} for good? This can't be undone.`, "Delete for good", item.purge)}
                      disabled={!item.canPurge}
                      title={item.purgeHint}
                      aria-label={`Delete ${item.name} forever`}
                      data-testid="trash-purge"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-red-200 bg-surface text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {open[item.key] && item.codes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-[76px]">
                      {item.codes.map((v) => (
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
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
