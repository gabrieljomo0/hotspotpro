"use client";

// Deleting a package: two choices (keep its customers online, or end their vouchers and sign them
// out), and a PACKAGE_RESTORE_MS window to restore it. Deleted packages live in their own
// "deletedPackages" store, so everything that sells packages keeps reading only the live list, while
// the server can still look one up for customers who were kept on it.

import { useEffect, type Dispatch, type SetStateAction } from "react";

import type { PackageGuard } from "../agents/agentPackages";
import type { RouterInfo } from "../data/dashboard-data";
import { PACKAGE_RESTORE_MS, type DeletedPackage, type Package, type Voucher } from "../shared/types";
import { usePersistedState, useSyncReady } from "./usePersistedState";
import { queueRouterActionMany } from "./queueRouterAction";
import { persistNow } from "./syncClient";

function expiresAt(voucher: Voucher) {
  return (voucher as Voucher & { expiresAtMs?: number }).expiresAtMs;
}

/** Customers with time left on these packages, and vouchers not started yet. */
export function packageVoucherUsage(vouchers: Voucher[], packageNames: string[], now = Date.now()) {
  const names = new Set(packageNames);
  const inUse: Voucher[] = [];
  let unused = 0;
  for (const voucher of vouchers) {
    if (!names.has(voucher.packageName)) continue;
    const exp = expiresAt(voucher);
    if (voucher.status === "Used" && !(exp && exp <= now)) inUse.push(voucher);
    else if (voucher.status === "Available") unused += 1;
  }
  return { inUse, unused };
}

export function usePackageTrash(deps: {
  packages: Package[];
  setPackages: Dispatch<SetStateAction<Package[]>>;
  vouchers: Voucher[];
  setVouchers: Dispatch<SetStateAction<Voucher[]>>;
  routers: RouterInfo[];
  canAct: PackageGuard;
  showToast: (message: string) => void;
  logActivity: (category: "Package", message: string) => void;
}) {
  const { packages, setPackages, vouchers, setVouchers, routers, canAct, showToast, logActivity } = deps;
  const [deletedPackages, setDeletedPackages] = usePersistedState<DeletedPackage[]>("deletedPackages", []);
  // Only tidy the Trash once the real data has loaded (before that the lists hold sample data).
  const syncReady = useSyncReady();

  useEffect(() => {
    if (!syncReady) return;
    const now = Date.now();
    // Vouchers go by the package's name: those of a package on sale are never cleared for a deleted namesake.
    const live = new Set(packages.map((p) => p.name));
    // One made again under the name of a package deleted before the Trash existed takes its vouchers over.
    let nextDeleted = deletedPackages.some((d) => d.orphan && live.has(d.pkg.name)) ? deletedPackages.filter((d) => !d.orphan || !live.has(d.pkg.name)) : deletedPackages;
    let nextVouchers = vouchers;

    // Vouchers whose package was deleted before the Trash existed: give them a Trash entry from today,
    // so they show there and are cleared after a week like everything else.
    const known = new Set([...packages.map((p) => p.name), ...deletedPackages.map((d) => d.pkg.name)]);
    const orphanNames = [...new Set(vouchers.map((v) => v.packageName).filter((n) => n && !known.has(n)))];
    if (orphanNames.length > 0) {
      nextDeleted = [
        ...orphanNames.map((name) => ({
          pkg: { id: `orphan-${name}`, name } as Package,
          deletedAtMs: now,
          keepCustomers: false,
          endedVouchers: [],
          orphan: true,
        })),
        ...nextDeleted,
      ];
    }

    // A week after deleting: remove the entry and its vouchers for good. A voucher a customer is still
    // using is kept until their time runs out; the entry goes once none are left.
    const expired = nextDeleted.filter((d) => now - d.deletedAtMs >= PACKAGE_RESTORE_MS);
    if (expired.length > 0) {
      const stillUsed = new Set<string>();
      for (const d of expired) for (const v of packageVoucherUsage(vouchers, [d.pkg.name], now).inUse) stillUsed.add(v.code);
      const names = new Set(expired.map((d) => d.pkg.name).filter((name) => !live.has(name)));
      nextVouchers = vouchers.filter((v) => !names.has(v.packageName) || stillUsed.has(v.code));
      nextDeleted = nextDeleted.filter((d) => !expired.includes(d) || (names.has(d.pkg.name) && nextVouchers.some((v) => v.packageName === d.pkg.name)));
    }

    if (nextVouchers !== vouchers && nextVouchers.length !== vouchers.length) {
      setVouchers(nextVouchers);
      void persistNow("vouchers", nextVouchers);
    }
    if (nextDeleted !== deletedPackages && (nextDeleted.length !== deletedPackages.length || orphanNames.length > 0)) {
      setDeletedPackages(nextDeleted);
      void persistNow("deletedPackages", nextDeleted);
    }
  }, [syncReady, deletedPackages, vouchers, packages, setDeletedPackages, setVouchers]);

  function linkedRouterIps() {
    return routers.filter((r) => typeof r.provisioningToken === "string" && r.provisioningToken.length > 0).map((r) => r.ip);
  }

  /** Delete packages. keepCustomers=false also ends their vouchers and signs those customers out. */
  function deletePackages(ids: string[], keepCustomers: boolean) {
    const allowed = packages.filter((pkg) => ids.includes(pkg.id) && canAct("disableDelete", pkg));
    if (allowed.length < ids.length) showToast("You don't have permission to delete some of these packages. Ask admin.");
    if (allowed.length === 0) return;
    const now = Date.now();
    const names = new Set(allowed.map((pkg) => pkg.name));

    const ended = new Map<string, { code: string; status: Voucher["status"] }[]>();
    const signOut: Voucher[] = [];
    let nextVouchers = vouchers;
    if (!keepCustomers) {
      nextVouchers = vouchers.map((voucher) => {
        if (!names.has(voucher.packageName) || voucher.status === "Expired") return voucher;
        const list = ended.get(voucher.packageName) ?? [];
        list.push({ code: voucher.code, status: voucher.status });
        ended.set(voucher.packageName, list);
        const exp = expiresAt(voucher);
        if (voucher.status === "Used" && !(exp && exp <= now)) signOut.push(voucher);
        return { ...voucher, status: "Expired" as const };
      });
    }

    const entries: DeletedPackage[] = allowed.map((pkg) => ({ pkg, deletedAtMs: now, keepCustomers, endedVouchers: ended.get(pkg.name) ?? [] }));
    const nextDeleted = [...entries, ...deletedPackages.filter((d) => !allowed.some((pkg) => pkg.id === d.pkg.id))];
    const nextPackages = packages.filter((pkg) => !allowed.includes(pkg));

    setDeletedPackages(nextDeleted);
    if (!keepCustomers) setVouchers(nextVouchers);
    setPackages(nextPackages);
    void (async () => {
      // Deleted list first: the server must never see a package gone that its kept customers still need.
      await persistNow("deletedPackages", nextDeleted);
      if (!keepCustomers) await persistNow("vouchers", nextVouchers);
      await persistNow("packages", nextPackages);
      const linked = linkedRouterIps();
      for (const voucher of signOut) {
        const where = routers.filter((r) => (r.liveUsers ?? []).includes(voucher.code)).map((r) => r.ip);
        queueRouterActionMany(where.length > 0 ? where : linked, "kick-user", { username: voucher.code });
      }
    })();

    const label = allowed.length === 1 ? `"${allowed[0].name}"` : `${allowed.length} packages`;
    showToast(
      keepCustomers
        ? `Deleted ${label}. Customers on it stay online. It is in the Trash for 7 days.`
        : `Deleted ${label}. ${signOut.length} customer(s) signed out. It is in the Trash for 7 days.`,
    );
    logActivity(
      "Package",
      keepCustomers
        ? `Deleted ${label} (customers kept online).`
        : `Deleted ${label} and ended its vouchers (${signOut.length} customer(s) signed out).`,
    );
  }

  /** Put deleted packages back (one id or many). Kept customers were never signed out; ended vouchers work again. */
  function restoreDeletedPackage(idOrIds: string | string[]) {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    let nextVouchers = vouchers;
    let nextPackages = packages;
    let nextDeleted = deletedPackages;
    let vouchersChanged = false;
    const restored: string[] = [];
    const problems: string[] = [];
    let workAgain = 0;
    for (const id of ids) {
      const entry = nextDeleted.find((d) => d.pkg.id === id);
      if (!entry) continue;
      if (entry.orphan) {
        problems.push(`"${entry.pkg.name}" was deleted before the Trash existed, so its details are gone. Create the package again instead.`);
        continue;
      }
      if (Date.now() - entry.deletedAtMs >= PACKAGE_RESTORE_MS) {
        problems.push(`"${entry.pkg.name}" was deleted more than 7 days ago and can't be restored.`);
        continue;
      }
      if (nextPackages.some((pkg) => pkg.name === entry.pkg.name)) {
        problems.push(`A package called "${entry.pkg.name}" already exists. Rename it, then restore.`);
        continue;
      }
      const before = new Map(entry.endedVouchers.map((v) => [v.code, v.status]));
      if (before.size > 0) {
        nextVouchers = nextVouchers.map((voucher) =>
          voucher.status === "Expired" && before.has(voucher.code) ? { ...voucher, status: before.get(voucher.code)! } : voucher,
        );
        vouchersChanged = true;
        if (!entry.keepCustomers) workAgain += before.size;
      }
      nextPackages = [entry.pkg, ...nextPackages];
      nextDeleted = nextDeleted.filter((d) => d.pkg.id !== id);
      restored.push(entry.pkg.name);
    }
    if (restored.length > 0) {
      setPackages(nextPackages);
      if (vouchersChanged) setVouchers(nextVouchers);
      setDeletedPackages(nextDeleted);
      const finalPackages = nextPackages;
      const finalVouchers = nextVouchers;
      const finalDeleted = nextDeleted;
      void (async () => {
        // Live list first, so the package is never missing for its customers in between.
        await persistNow("packages", finalPackages);
        if (vouchersChanged) await persistNow("vouchers", finalVouchers);
        await persistNow("deletedPackages", finalDeleted);
        queueRouterActionMany(linkedRouterIps(), "sync-packages");
      })();
      for (const name of restored) logActivity("Package", `Restored deleted package "${name}".`);
    }
    const what = restored.length === 1 ? `"${restored[0]}"` : `${restored.length} packages`;
    const done =
      restored.length === 0
        ? ""
        : workAgain > 0
          ? `Restored ${what}. ${workAgain} voucher(s) work again; customers who were signed out can log in with their remaining time.`
          : `Restored ${what}. Customers on it stayed online.`;
    const msg = [done, ...problems].filter(Boolean).join(" ");
    if (msg) showToast(msg);
  }

  /** Empty Trash entries now (one id or many): the packages and their vouchers are deleted for good. */
  function purgeDeletedPackage(idOrIds: string | string[]) {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    let nextVouchers = vouchers;
    let nextDeleted = deletedPackages;
    const gone: string[] = [];
    const kept: string[] = [];
    for (const id of ids) {
      const entry = nextDeleted.find((d) => d.pkg.id === id);
      if (!entry) continue;
      if (entry.keepCustomers && packageVoucherUsage(nextVouchers, [entry.pkg.name]).inUse.length > 0) {
        kept.push(entry.pkg.name);
        continue;
      }
      if (!packages.some((pkg) => pkg.name === entry.pkg.name)) nextVouchers = nextVouchers.filter((v) => v.packageName !== entry.pkg.name);
      nextDeleted = nextDeleted.filter((d) => d.pkg.id !== id);
      gone.push(entry.pkg.name);
    }
    const removed = vouchers.length - nextVouchers.length;
    if (gone.length > 0) {
      setDeletedPackages(nextDeleted);
      if (removed > 0) setVouchers(nextVouchers);
      const finalVouchers = nextVouchers;
      const finalDeleted = nextDeleted;
      void (async () => {
        if (removed > 0) await persistNow("vouchers", finalVouchers);
        await persistNow("deletedPackages", finalDeleted);
      })();
      logActivity("Package", `Permanently deleted package${gone.length === 1 ? "" : "s"} ${gone.map((n) => `"${n}"`).join(", ")} and ${removed} voucher(s) from the Trash.`);
    }
    const parts: string[] = [];
    if (gone.length > 0) parts.push(`${gone.length === 1 ? `"${gone[0]}"` : `${gone.length} packages`} and ${removed} voucher(s) deleted for good.`);
    if (kept.length > 0) parts.push(`Customers kept on ${kept.map((n) => `"${n}"`).join(", ")} still have time left, so ${kept.length === 1 ? "it stays" : "they stay"} until they finish.`);
    if (parts.length) showToast(parts.join(" "));
  }

  return { deletedPackages, deletePackages, restoreDeletedPackage, purgeDeletedPackage };
}
