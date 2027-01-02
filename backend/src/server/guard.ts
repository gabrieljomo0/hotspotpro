// The guard at the door of the whole server. Every address may ask so much; one that floods it, or keeps trying things
// that do not exist or are not theirs, is turned away for a while, and longer each time it comes back.
//
// All customers of one hotspot, and its router, share one address, and so do thousands of phones of one network. So one
// of them may not shut the others out: routers, the customers' login page, signing in and payment messages are never
// blocked, and neither is anyone signed in. Those keep their own limits (limit.ts), and everything has the limit on
// requests per moment.

const WINDOW_MS = 10_000;
/** Requests from one address in 10 seconds. A full shop opening the login page stays far below. */
const MOST = Number(process.env.HOTSPOTPRO_GUARD_MOST) || 2000;
/** Requests from one address being answered at the same moment. */
const MOST_OPEN = 500;
const BAD_WINDOW_MS = 60_000;
/** Refused or unknown requests in a minute before the address is blocked. */
const MOST_BAD = 150;
/** Blocked for so many minutes: the first time, the second… */
const STEPS = [1, 5, 30, 120];
const KEEP = 20_000;

type Seen = { from: number; asked: number; open: number; badFrom: number; bad: number; until: number; times: number; last: number };
export type Blocked = { address: string; why: string; at: number; until: number; refused: number };
const seen = new Map<string, Seen>();
let blocks: Blocked[] = [];
const hours = new Map<number, number>();

/** What a scanner looks for. Nothing here has such an address. */
const PROBE = /\.(env|git|php|asp|aspx|jsp|cgi|sql|bak|ini|ya?ml)\b|\/(wp-|wordpress|phpmyadmin|cgi-bin|vendor\/|\.well-known\/\.|actuator|boaform|solr|owa\/)|\.\.[/\\]|%2e%2e|<script|union(\s|%20|\+)+select/i;
export const isProbe = (url: string) => PROBE.test(url);

const local = (address: string) => address === "local" || address === "proxy" || address === "::1" || /^127\./.test(address);
const never = (path: string) => /^\/api\/(provision|portal|auth|webhooks|health|radius|billing\/paystack-webhook)(\/|$)/.test(path);

function rowOf(address: string, now: number): Seen {
  let row = seen.get(address);
  if (!row) {
    if (seen.size >= KEEP) for (const [k, r] of seen) { if (!r.open && r.until < now) seen.delete(k); if (seen.size < KEEP * 0.8) break; }
    seen.set(address, (row = { from: now, asked: 0, open: 0, badFrom: now, bad: 0, until: 0, times: 0, last: now }));
  }
  // A quiet day clears the record.
  if (now - row.last > 86_400_000) row.times = 0;
  row.last = now;
  return row;
}

function turnedAway(address: string, now: number) {
  const hour = Math.floor(now / 3_600_000);
  hours.set(hour, (hours.get(hour) ?? 0) + 1);
  for (const h of hours.keys()) if (h <= hour - 24) hours.delete(h);
  const block = blocks.find((b) => b.address === address && b.until > now);
  if (block) block.refused += 1;
}

function block(address: string, row: Seen, why: string, now: number) {
  if (row.until > now) return;
  const minutes = STEPS[Math.min(row.times, STEPS.length - 1)];
  row.times += 1;
  row.until = now + minutes * 60_000;
  row.bad = 0;
  blocks = [{ address, why, at: now, until: row.until, refused: 0 }, ...blocks].slice(0, 100);
  console.warn(`[guard] ${address} turned away for ${minutes} min: ${why}`);
}

/**
 * Seconds this address has to wait, or 0: let it in, and call `leave` when it is answered.
 * `signedIn` is asked only when it matters.
 */
export function enter(address: string, path: string, signedIn: () => boolean, now = Date.now()): number {
  if (local(address)) return 0;
  const row = rowOf(address, now);
  if (now - row.from >= WINDOW_MS) { row.from = now; row.asked = 0; }
  row.asked += 1;
  const flood = row.asked > MOST || row.open >= MOST_OPEN;
  const blocked = row.until > now;
  if ((flood || blocked) && !(blocked && !flood && (never(path) || signedIn()))) {
    if (flood && !never(path) && !signedIn()) block(address, row, "Too many requests at once", now);
    turnedAway(address, now);
    return Math.max(1, Math.ceil(((row.until > now ? row.until : row.from + WINDOW_MS) - now) / 1000));
  }
  row.open += 1;
  return 0;
}

/** The answer is out. `status` tells whether it was something they had no business with. */
export function leave(address: string, url: string, path: string, status: number, hasCookie = false, now = Date.now()) {
  if (local(address)) return;
  const row = seen.get(address);
  if (!row) return;
  row.open = Math.max(0, row.open - 1);
  if (never(path)) return;
  // (A dashboard left open after the sign-in ran out keeps asking and is refused: that is no attack.)
  const weight = isProbe(url) ? 30 : !hasCookie && [401, 403, 404, 405, 413].includes(status) ? 1 : 0;
  if (!weight) return;
  if (now - row.badFrom >= BAD_WINDOW_MS) { row.badFrom = now; row.bad = 0; }
  row.bad += weight;
  if (row.bad >= MOST_BAD) block(address, row, isProbe(url) ? "Looking for ways in" : "Kept trying what is not allowed", now);
}

export function guardReport(now = Date.now()) {
  const refused = [...hours.values()].reduce((sum, n) => sum + n, 0);
  return { refused, blocked: blocks.filter((b) => b.until > now), past: blocks.filter((b) => b.until <= now && now - b.at < 86_400_000).slice(0, 20) };
}

/** Let an address in again. False: it was not blocked. */
export function unblock(address: string, now = Date.now()): boolean {
  const row = seen.get(address);
  if (!row || row.until <= now) return false;
  row.until = 0; row.times = 0; row.bad = 0; row.asked = 0;
  blocks = blocks.map((b) => (b.address === address && b.until > now ? { ...b, until: now } : b));
  return true;
}
