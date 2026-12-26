"use client";

// Change the package of one voucher, used or not.

import { useState } from "react";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";

export function ChangePackageDialog({ voucher, onClose }: { voucher: Voucher; onClose: () => void }) {
  const { vouchersAction, packages } = useDashboard();
  const [name, setName] = useState("");
  const choices = packages.filter((p) => p.name !== voucher.packageName && (p.status === "Active" || p.status === "Hidden"));
  return (
    <Dialog title={`Change package: ${voucher.code}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!name) return; onClose(); void vouchersAction([voucher.code], "package", { packageName: name }); }}>
        <select value={name} onChange={(e) => setName(e.target.value)} aria-label="New package" data-testid="adjust-package" className={FIELD}>
          <option value="">Now {voucher.packageName}. Choose a new one</option>
          {choices.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={!name} data-testid="adjust-save" className={MAIN}>Change package</button>
        </div>
      </form>
    </Dialog>
  );
}
