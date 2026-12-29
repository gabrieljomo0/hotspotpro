// A voucher whose QR code was just scanned. Kept in this browser for a few minutes while the phone goes through the
// router to the login page, which takes it from here and signs in with it.

const KEY = "hotspotpro:scanned";
const FRESH_MS = 5 * 60_000;
export type Scanned = { code: string; password: string };

export function keepScanned(v: Scanned) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...v, at: Date.now() })); } catch { /* private window: it is typed instead */ }
}

/** The scanned voucher, once. */
export function takeScanned(): Scanned | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Scanned & { at: number }) | null;
    localStorage.removeItem(KEY);
    return v && typeof v.code === "string" && v.code && Date.now() - v.at < FRESH_MS ? { code: v.code, password: typeof v.password === "string" && v.password ? v.password : v.code } : null;
  } catch {
    return null;
  }
}

/** What a voucher's QR code says. After the # nothing is sent to a server by opening it. */
export const scanLink = (base: string, code: string, password?: string | null) => `${base}#${encodeURIComponent(code)}${password && password !== code ? `&${encodeURIComponent(password)}` : ""}`;

export function readScanLink(hash: string): Scanned | null {
  try {
    const [code = "", password = ""] = hash.replace(/^#/, "").split("&").map(decodeURIComponent);
    return code && code.length <= 64 ? { code, password: password.slice(0, 64) } : null;
  } catch {
    return null;
  }
}
