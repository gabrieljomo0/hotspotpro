import { saveTable } from "@/lib/pdf";
import { sym } from "../shared/currency";
import { isFreeVoucher } from "../shared/sale";
import type { Package, Voucher, VoucherBatch } from "../shared/types";

/** What this voucher costs, as it is written: what it was sold for, else its batch's price, else its package's. */
export function voucherPrice(v: Voucher, batch: VoucherBatch | undefined, pkg: Package | undefined): string {
  return String(v.soldPrice ?? batch?.price ?? pkg?.price ?? "");
}

/** The voucher list as a PDF: only the code and the amount, with the total on top. Long lists go three across to save paper. */
export function saveVoucherFile(name: string, vouchers: Voucher[], batches: VoucherBatch[], packages: Package[]) {
  const batchOf = new Map(batches.map((b) => [b.id, b]));
  const pkgOf = new Map(packages.map((p) => [p.name, p]));
  const amounts = vouchers.map((v) => (isFreeVoucher(v) ? 0 : Number(voucherPrice(v, batchOf.get(v.batchId ?? ""), pkgOf.get(v.packageName)).replace(/[^0-9.]/g, "")) || 0));
  const across = vouchers.length > 30 ? 3 : 1;
  const rows: unknown[][] = [Array.from({ length: across }, () => ["Voucher code", "Amount"]).flat()];
  for (let i = 0; i < vouchers.length; i += across) rows.push(vouchers.slice(i, i + across).flatMap((v, k) => [v.code, amounts[i + k]!.toFixed(2)]));
  saveTable(
    name.replace(/[\\/:*?"<>|]/g, "-") || "vouchers",
    "Vouchers",
    rows,
    `${vouchers.length.toLocaleString("en-GB")} voucher${vouchers.length === 1 ? "" : "s"} · Total ${sym()} ${amounts.reduce((a, b) => a + b, 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  );
}
