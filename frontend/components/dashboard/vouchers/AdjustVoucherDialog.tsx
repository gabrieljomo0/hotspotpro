"use client";

// Add time, add data, or change the package of one voucher a customer has already used.

import { useState } from "react";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";
import { Dialog, FIELD, MAIN, PLAIN } from "./UnusedVoucherDialogs";

const MINUTES: Record<string, number> = { Minutes: 1, Hours: 60, Days: 1440 };

export function AdjustVoucherDialog({ voucher, kind, onClose }: { voucher: Voucher; kind: "time" | "data" | "package"; onClose: () => void }) {
  const { extendUserAccess, topUpUserData, changeUserPackage, packages } = useDashboard();
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState("Hours");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const right = kind === "package" ? !!name : n > 0 && (kind === "data" ? n <= 10_000 : n * MINUTES[unit] <= 366 * 1440);
  const choices = packages.filter((p) => p.name !== voucher.packageName && (p.status === "Active" || p.status === "Hidden"));
  const word = kind === "time" ? "Add time" : kind === "data" ? "Add data" : "Change package";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!right || busy) return;
    setBusy(true);
    const ok = await (kind === "time" ? extendUserAccess(voucher.code, `${n} ${unit}`) : kind === "data" ? topUpUserData(voucher.code, n) : changeUserPackage(voucher.code, name));
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog title={`${word}: ${voucher.code}`} onClose={onClose}>
      <form onSubmit={(e) => void save(e)}>
        {kind === "package" ? (
          <select value={name} onChange={(e) => setName(e.target.value)} aria-label="New package" data-testid="adjust-package" className={FIELD}>
            <option value="">Now {voucher.packageName}. Choose a new one</option>
            {choices.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        ) : (
          <div className="flex items-center gap-2">
            <input autoFocus type="number" min={0.1} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="How much" data-testid="adjust-amount" className={FIELD} />
            {kind === "data" ? <span className="px-2 text-sm font-semibold text-ink-2">GB</span> : (
              <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit" className={FIELD}>{Object.keys(MINUTES).map((u) => <option key={u}>{u}</option>)}</select>
            )}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={PLAIN}>Cancel</button>
          <button type="submit" disabled={!right || busy} data-testid="adjust-save" className={MAIN}>{busy ? "Saving…" : word}</button>
        </div>
      </form>
    </Dialog>
  );
}
