"use client";

// The vouchers part of the Trash: deleted vouchers, deleted batches and vouchers the admin marked
// expired. They live in their own "voucherTrash" store, so they are gone from the live list (they can't
// log in and the router drops them) until restored, and are removed for good after PACKAGE_RESTORE_MS.

import { useEffect, type Dispatch, type SetStateAction } from "react";

import { PACKAGE_RESTORE_MS, type Package, type Voucher, type VoucherBatch, type VoucherTrashEntry } from "../shared/types";
import { reconcileBatchesFromVouchers } from "../vouchers/reconcileBatches";
import { usePersistedState, useSyncReady } from "./usePersistedState";
import { persistNow } from "./syncClient";

export function useVoucherTrash(deps: {
  vouchers: Voucher[];
  setVouchers: Dispatch<SetStateAction<Voucher[]>>;
  voucherBatches: VoucherBatch[];
  setVoucherBatches: Dispatch<SetStateAction<VoucherBatch[]>>;
  packages: Package[];
  showToast: (message: string) => void;
  logActivity: (category: "Voucher", message: string) => void;
}) {
  const { vouchers, setVouchers, voucherBatches, setVoucherBatches, packages, showToast, logActivity } = deps;
  const [voucherTrash, setVoucherTrash] = usePersistedState<VoucherTrashEntry[]>("voucherTrash", []);
  const syncReady = useSyncReady();

  // A week after going in, an entry is removed for good.
  useEffect(() => {
    if (!syncReady) return;
    const now = Date.now();
    const keep = voucherTrash.filter((e) => now - e.trashedAtMs < PACKAGE_RESTORE_MS);
    if (keep.length !== voucherTrash.length) {
      setVoucherTrash(keep);
      void persistNow("voucherTrash", keep);
    }
  }, [syncReady, voucherTrash, setVoucherTrash]);

  /**
   * Put entries in the Trash and take their vouchers out of the live list. The Trash is saved FIRST,
   * then the list, so a voucher is never lost in between. Returns the new live list.
   */
  function trashEntries(entries: VoucherTrashEntry[], nextVouchers: Voucher[], nextBatches?: VoucherBatch[]) {
    const nextTrash = [...entries, ...voucherTrash];
    setVoucherTrash(nextTrash);
    setVouchers(nextVouchers);
    if (nextBatches) setVoucherBatches(nextBatches);
    return (async () => {
      await persistNow("voucherTrash", nextTrash);
      await persistNow("vouchers", nextVouchers);
      if (nextBatches) await persistNow("voucherBatches", nextBatches);
    })();
  }

  /** Put an entry back: its vouchers (as they were), its batch record, and relink kept vouchers. */
  function restoreVoucherTrash(id: string) {
    const entry = voucherTrash.find((e) => e.id === id);
    if (!entry) return;
    const live = new Set(vouchers.map((v) => v.code));
    const back = entry.vouchers.filter((v) => !live.has(v.code));
    const relink = new Set(entry.unlinkedCodes ?? []);
    let nextVouchers = [...back, ...vouchers];
    if (entry.batch && relink.size > 0) {
      nextVouchers = nextVouchers.map((v) => (relink.has(v.code) && !v.batchId ? { ...v, batchId: entry.batch!.id } : v));
    }
    const batchBack = !!entry.batch && !voucherBatches.some((b) => b.id === entry.batch!.id);
    // Batch counts follow the vouchers back.
    const nextBatches = reconcileBatchesFromVouchers(batchBack ? [entry.batch!, ...voucherBatches] : voucherBatches, nextVouchers, packages);
    const nextTrash = voucherTrash.filter((e) => e.id !== id);
    setVouchers(nextVouchers);
    setVoucherBatches(nextBatches);
    setVoucherTrash(nextTrash);
    void (async () => {
      // Live list first, so nothing is missing in between.
      await persistNow("vouchers", nextVouchers);
      await persistNow("voucherBatches", nextBatches);
      await persistNow("voucherTrash", nextTrash);
    })();
    const skipped = entry.vouchers.length - back.length;
    showToast(
      `Restored ${entry.label}${back.length > 0 ? ` (${back.length} voucher${back.length === 1 ? "" : "s"})` : ""}.${skipped > 0 ? ` ${skipped} already existed.` : ""}`,
    );
    logActivity("Voucher", `Restored ${entry.label} from the Trash.`);
  }

  /** Delete Trash entries for good. */
  function purgeVoucherTrash(ids: string[]) {
    const gone = voucherTrash.filter((e) => ids.includes(e.id));
    if (gone.length === 0) return;
    const nextTrash = voucherTrash.filter((e) => !ids.includes(e.id));
    setVoucherTrash(nextTrash);
    void persistNow("voucherTrash", nextTrash);
    const n = gone.reduce((sum, e) => sum + e.vouchers.length, 0);
    showToast(`Deleted ${gone.length === 1 ? gone[0].label : `${gone.length} items`} for good (${n} voucher${n === 1 ? "" : "s"}).`);
    logActivity("Voucher", `Permanently deleted ${gone.map((e) => e.label).join(", ")} from the Trash.`);
  }

  return { voucherTrash, trashEntries, restoreVoucherTrash, purgeVoucherTrash };
}
