"use client";

import { useState } from "react";
import { useDashboard } from "../context/DashboardContext";
import type { VoucherBatch } from "../shared/types";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";
import { BATCH_NAME_MAX, batchNameTaken } from "./batchName";

export function RenameBatch({ batch, onClose }: { batch: VoucherBatch; onClose: () => void }) {
  const { voucherBatches, renameBatch } = useDashboard();
  const [name, setName] = useState(batch.reference ?? "");
  const taken = batchNameTaken(voucherBatches, name, batch.id);
  return (
    <Dialog title="Edit batch name" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!name.trim() || taken) return; renameBatch(batch.id, name); onClose(); }}>
        <input autoFocus aria-label="Batch name" data-testid="batch-name" value={name} maxLength={BATCH_NAME_MAX} onChange={(e) => setName(e.target.value)} className={FIELD} />
        {taken && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">Another batch has this name already.</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={!name.trim() || taken} data-testid="batch-name-save" className={MAIN}>Save name</button>
        </div>
      </form>
    </Dialog>
  );
}
