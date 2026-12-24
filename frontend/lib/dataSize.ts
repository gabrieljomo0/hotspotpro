// Data sizes the way phones, ISPs and mobile networks count them: 1 MB = 1,000,000 bytes, 1 GB = 1,000 MB.
// So a 5 GB voucher reads 5 GB, and what was used matches the customer's phone. The server's copy: src/server/dataSize.ts.

export const MB = 1_000_000;
export const GB = 1_000_000_000;

/** 950 KB, 7.8 MB, 238 MB, 1.25 GB, 5 GB */
export function dataText(bytes: number): string {
  if (!(bytes > 0)) return "0 MB";
  const show = (n: number, unit: string) => `${Number(n.toFixed(unit === "KB" || (unit === "MB" && n >= 99.95) ? 0 : unit === "MB" ? 1 : 2))} ${unit}`;
  if (bytes < 999_500) return show(Math.max(1, bytes / 1000), "KB");
  if (bytes < 999.5 * MB) return show(bytes / MB, "MB");
  if (bytes < 999.995 * GB) return show(bytes / GB, "GB");
  return show(bytes / (1000 * GB), "TB");
}

/** What a package of `value` MB or GB holds, in bytes. */
export const packageDataBytes = (value: number, unit: string | undefined) => value * (unit === "GB" ? GB : MB);
