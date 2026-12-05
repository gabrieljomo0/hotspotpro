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

  /** Put entries back (one id or many): their vouchers (as they were), batch records, and relink kept vouchers. */
  function restoreVoucherTrash(idOrIds: string | string[]) {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    let nextVouchers = vouchers;
    let batches = voucherBatches;
    let nextTrash = voucherTrash;
    const labels: string[] = [];
    let backCount = 0;
    let skipped = 0;
    for (const id of ids) {
      const entry = nextTrash.find((e) => e.id === id);
      if (!entry) continue;
      const live = new Set(nextVouchers.map((v) => v.code));
      const back = entry.vouchers.filter((v) => !live.has(v.code));
      const relink = new Set(entry.unlinkedCodes ?? []);
      nextVouchers = [...back, ...nextVouchers];
      if (entry.batch && relink.size > 0) {
        nextVouchers = nextVouchers.map((v) => (relink.has(v.code) && !v.batchId ? { ...v, batchId: entry.batch!.id } : v));
      }
      if (entry.batch && !batches.some((b) => b.id === entry.batch!.id)) batches = [entry.batch, ...batches];
      nextTrash = nextTrash.filter((e) => e.id !== id);
      labels.push(entry.label);
      backCount += back.length;
      skipped += entry.vouchers.length - back.length;
    }
    if (labels.length === 0) return;
    // Batch counts follow the vouchers back.
    const nextBatches = reconcileBatchesFromVouchers(batches, nextVouchers, packages);
    setVouchers(nextVouchers);
    setVoucherBatches(nextBatches);
    setVoucherTrash(nextTrash);
    const finalVouchers = nextVouchers;
    const finalTrash = nextTrash;
    void (async () => {
      // Live list first, so nothing is missing in between.
      await persistNow("vouchers", finalVouchers);
      await persistNow("voucherBatches", nextBatches);
      await persistNow("voucherTrash", finalTrash);
    })();
    const what = labels.length === 1 ? labels[0] : `${labels.length} items`;
    showToast(
      `Restored ${what}${backCount > 0 ? ` (${backCount} voucher${backCount === 1 ? "" : "s"})` : ""}.${skipped > 0 ? ` ${skipped} already existed.` : ""}`,
    );
    for (const label of labels) logActivity("Voucher", `Restored ${label} from the Trash.`);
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
