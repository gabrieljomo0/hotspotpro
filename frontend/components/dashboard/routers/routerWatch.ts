import type { ControlInfo } from "./routerConnection";

// Several cards of one page want to know how the routers are doing. They share one question to the server,
// asked as often as the most impatient of them needs, and not at all while the page is not looked at.

type Routers = Record<string, ControlInfo>;
type Watch = { listeners: Map<(routers: Routers) => void, number>; last: Routers | null; askedAt: number; asking: boolean; refused: boolean; timer: number };
const watches = new Map<string, Watch>();

async function ask(ip: string, watch: Watch) {
  if (watch.asking || watch.refused || document.hidden) return;
  watch.asking = true;
  watch.askedAt = Date.now();
  try {
    const response = await fetch(`/api/routers/control${ip ? `?ip=${encodeURIComponent(ip)}` : ""}`, { cache: "no-store", credentials: "same-origin" });
    if (response.status === 401 || response.status === 403) watch.refused = true; // agents may not ask
    if (!response.ok) return;
    const json = (await response.json()) as { routers?: Routers } & Partial<ControlInfo>;
    watch.last = ip ? { [ip]: json as ControlInfo } : (json.routers ?? {});
    for (const listener of [...watch.listeners.keys()]) listener(watch.last);
  } catch {
    /* keep what we know */
  } finally {
    watch.asking = false;
  }
}

/** ip "" = every router. Returns how to stop. */
export function watchRouters(ip: string, everyMs: number, listener: (routers: Routers) => void): () => void {
  let watch = watches.get(ip);
  if (!watch) watches.set(ip, (watch = { listeners: new Map(), last: null, askedAt: 0, asking: false, refused: false, timer: 0 }));
  const mine = watch;
  mine.listeners.set(listener, everyMs);
  const due = () => { if (Date.now() - mine.askedAt >= Math.min(...mine.listeners.values()) - 200) void ask(ip, mine); };
  // (A card that comes later gets what is known now, after it has been drawn.)
  if (mine.last && Date.now() - mine.askedAt < 5000) { const known = mine.last; queueMicrotask(() => { if (mine.listeners.has(listener)) listener(known); }); }
  else void ask(ip, mine);
  if (!mine.timer) mine.timer = window.setInterval(due, 1000);
  document.addEventListener("visibilitychange", due);
  return () => {
    document.removeEventListener("visibilitychange", due);
    mine.listeners.delete(listener);
    if (mine.listeners.size) return;
    window.clearInterval(mine.timer);
    watches.delete(ip);
  };
}
