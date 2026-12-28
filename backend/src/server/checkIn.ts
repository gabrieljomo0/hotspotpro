// What a router gets at its check-in (every 10 seconds).
//
// The complete script is about 160 KB: every setting, rule and page check. Sending it every 10 seconds costs each
// owner over 1 GB of internet a day, and the server most of its time. So a router gets
//   - everything: after its settings changed, after a restart (its or ours), and every 10 minutes, so whatever
//     somebody changed on the router by hand is put right;
//   - what is new: when only vouchers, logins or commands changed;
//   - a few lines (still alive, its log, its access points): when nothing changed.

import crypto from "node:crypto";
import { buildControl, quietScript, routerByToken, routerMode } from "./control";
import { latestTicketForToken } from "./portalLogin";
import { portalPushCodes, vouchersUnsent } from "./localUsers";
import { pppoeUnsent } from "./pppoe";
import { currentTenantId, hasQueuedJobs, routerNews } from "./store";

/** The same settings go out this many times before the router is trusted to have them (a download can fail). */
const TIMES = 3;
const EVERYTHING_MS = 10 * 60_000;
/** Things that follow the clock (a voucher's last day, a schedule) are looked at this often. */
const LOOK_MS = 60_000;

type Seen = { news: number; mode: string; hash: string; times: number; fullAt: number; builtAt: number; up: number; origin: string };
const routers = new Map<string, Seen>();

/** RouterOS uptime in seconds ("1w2d3h4m5s", or as a script writes it: "1w2d03:04:05"), or null. */
export function uptimeSeconds(text: string | null | undefined): number | null {
  const m = /^(?:(\d+)w)?(?:(\d+)d)?(?:(\d+):(\d+):(\d+)|(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?)$/.exec(text ?? "");
  if (!text || !m) return null;
  const [w, d, h, min, s, h2, min2, s2] = m.slice(1).map((x) => Number(x ?? 0));
  return w * 604_800 + d * 86_400 + (h + h2) * 3600 + (min + min2) * 60 + s + s2;
}

/** 788645 → "1w2d3h4m5s". */
export function uptimeText(seconds: number): string {
  let left = Math.max(0, Math.floor(seconds)), out = "";
  for (const [unit, size] of [["w", 604_800], ["d", 86_400], ["h", 3600], ["m", 60], ["s", 1]] as const) {
    const n = Math.floor(left / size);
    left -= n * size;
    if (n) out += `${n}${unit}`;
  }
  return out || "0s";
}

/** Inside the router's business. Null when there is no such router. */
export function checkInAnswer(token: string, origin: string, uptime: string | null, now = Date.now()): string | null {
  const router = routerByToken(token);
  if (!router) return null;
  const up = uptimeSeconds(uptime);
  const news = routerNews(currentTenantId() ?? "");
  const mode = routerMode(router);
  const was = routers.get(token);
  // Without its uptime we cannot see a restart: then it always gets everything.
  const known = !!was && up !== null && up >= was.up && was.origin === origin && was.mode === mode;
  const trusted = known && was.times >= TIMES && now - was.fullAt < EVERYTHING_MS;
  const waiting = hasQueuedJobs(token) || portalPushCodes(token).length > 0 || !!latestTicketForToken(token) || vouchersUnsent(token) || pppoeUnsent(token);
  const open = !mode.startsWith("off") && mode.endsWith("|open"); // a cut or locked router hears so every time
  if (open && trusted && !waiting && was.news === news && now - was.builtAt < LOOK_MS) {
    was.up = up;
    return quietScript(token, origin);
  }

  const built = buildControl(token, origin);
  if (!built) return null;
  const hash = crypto.createHash("sha1").update(built.settled).digest("base64");
  const same = known && was.hash === hash;
  const lean = open && trusted && same ? built.lean : null;
  if (routers.size > 20_000) routers.clear();
  routers.set(token, {
    // Read again: making the script can itself note something down.
    news: routerNews(currentTenantId() ?? ""), mode, hash, up: up ?? 0, origin, builtAt: now,
    times: lean ? was!.times : same ? Math.min(TIMES, was!.times + 1) : 1,
    fullAt: lean ? was!.fullAt : now,
  });
  return lean ? lean() : built.full();
}
