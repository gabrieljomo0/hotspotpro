"use client";

// A voucher given to someone for free: taken out of the revenue, and counted again when that was a mistake.

import { Gift, Undo2 } from "lucide-react";
import { useDashboard } from "../context/DashboardContext";
import { useVoucherRights } from "./voucherRights";
import { MenuItem } from "../shared/ActionMenu";
import { askConfirm } from "../shared/askConfirm";
import { sym } from "../shared/currency";
import { isFreeVoucher, wasUsed } from "../shared/sale";
import type { Voucher } from "../shared/types";

/** Online ones were paid for with real money; one that expired unused was never a sale. */
export const canBeFree = (v: Voucher) => !isFreeVoucher(v) && v.saleType !== "Online" && !v.removedAtMs && (v.status === "Available" || wasUsed(v));
/** Only what was marked by hand goes back: a voucher made as a giveaway stays one. */
export const canCountAgain = (v: Voucher) => !!v.freeByHand;

export function askFree(list: Voucher[]) {
  const sold = list.filter(wasUsed);
  const worth = Math.round(sold.reduce((sum, v) => sum + (v.soldPrice ?? 0), 0) * 100) / 100;
  const one = list.length === 1;
  const what = one ? `voucher ${list[0].code}` : `${list.length} vouchers`;
  const money = !sold.length
    ? `${one ? "It is" : "They are"} not counted as a sale when used.`
    : `${worth > 0 ? `${sym()} ${worth.toLocaleString()} comes` : one ? "It comes" : "They come"} out of your revenue and out of the seller's sales.`;
  return askConfirm(`Mark ${what} as given for free? ${money} The internet keeps working.`, "Mark as free", { calm: true });
}

export function FreeVoucherItem({ voucher, onClose }: { voucher: Voucher | undefined; onClose: () => void }) {
  const { voucherAction } = useDashboard();
  const { owner } = useVoucherRights();
  if (!voucher || !owner) return null;
  if (canCountAgain(voucher)) {
    return <MenuItem icon={Undo2} testId="menu-paid" onClick={() => { onClose(); void voucherAction([voucher.code], "paid"); }}>Not free, count it again</MenuItem>;
  }
  if (!canBeFree(voucher)) return null;
  return (
    <MenuItem icon={Gift} tone="amber" testId="menu-free" onClick={() => { onClose(); void askFree([voucher]).then((ok) => { if (ok) void voucherAction([voucher.code], "free"); }); }}>
      Given for free, not sold
    </MenuItem>
  );
}
