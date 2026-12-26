import { saveCsv } from "@/lib/csv";
import { isFreeVoucher } from "../shared/sale";
import type { Package, Voucher, VoucherBatch } from "../shared/types";

/** What this voucher costs, as it is written: what it was sold for, else its batch's price, else its package's. */
export function voucherPrice(v: Voucher, batch: VoucherBatch | undefined, pkg: Package | undefined): string {
  return String(v.soldPrice ?? batch?.price ?? pkg?.price ?? "");
}

/** The voucher file: only the code and the amount, the amount as a plain number so that it can be added up. */
export function saveVoucherFile(name: string, vouchers: Voucher[], batches: VoucherBatch[], packages: Package[]) {
  const batchOf = new Map(batches.map((b) => [b.id, b]));
  const pkgOf = new Map(packages.map((p) => [p.name, p]));
  saveCsv(`${name.replace(/[\\/:*?"<>|]/g, "-") || "vouchers"}.csv`, [
    ["Voucher code", "Amount"],
    ...vouchers.map((v) => [v.code, isFreeVoucher(v) ? "0" : voucherPrice(v, batchOf.get(v.batchId ?? ""), pkgOf.get(v.packageName)).replace(/[^0-9.]/g, "") || "0"]),
  ]);
}
