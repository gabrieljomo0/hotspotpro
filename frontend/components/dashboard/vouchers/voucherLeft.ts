import type { Package, Voucher } from "../shared/types";

/** The data a voucher's package allows, in bytes; null when it has no data limit (or counts days only). */
export function voucherDataCap(voucher: Voucher, pkg: Package | undefined): number | null {
  if (!pkg || pkg.fupValue === null || pkg.fupValue === undefined || pkg.fupValue <= 0) return null;
  const limitBy = voucher.limitBy ?? pkg.limitBy ?? "both";
  if (limitBy === "days") return null;
  return pkg.fupValue * (pkg.fupUnit === "GB" ? 1024 ** 3 : 1024 ** 2);
}

/** Time and data left on a voucher right now. null means "no limit of that kind" (or not known yet). */
/** `seenBytes`: data from the router's traffic reports, for routers without cloud login (the larger figure is used). */
export function voucherLeft(voucher: Voucher, pkg: Package | undefined, now = Date.now(), seenBytes = 0) {
  const cap = voucherDataCap(voucher, pkg);
  const used = Math.max(voucher.bytesUsed ?? 0, seenBytes);
  const limitBy = voucher.limitBy ?? pkg?.limitBy ?? "both";
  return {
    msLeft: limitBy !== "data" && typeof voucher.expiresAtMs === "number" ? Math.max(0, voucher.expiresAtMs - now) : null,
    bytesUsed: used,
    bytesCap: cap,
    bytesLeft: cap === null ? null : Math.max(0, cap - used),
  };
}

export function formatBytes(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  if (n === 0) return "0 MB";
  const gb = n / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
}

export function formatLeft(ms: number | null) {
  if (ms === null) return "—";
  if (ms <= 0) return "Ended";
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), min = m % 60;
  return d ? `${d} d ${h} h` : h ? `${h} h ${min} min` : `${min} min`;
}
