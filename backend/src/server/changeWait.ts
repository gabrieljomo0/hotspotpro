// A dashboard asks "anything new?" and the answer waits until there is something, instead of the dashboard
// asking again every 2 seconds. Changes show at once, and an open dashboard costs far fewer requests.

const waiting = new Map<string, Set<() => void>>();
let open = 0;
let closing = false;
/** Above this many open dashboards the server answers at once, and they ask every few seconds as before. */
const MOST = 3000;

export const waitingNow = () => open;

/** Something of this business was saved. */
export function wake(tenantId: string) {
  const list = waiting.get(tenantId);
  if (!list) return;
  waiting.delete(tenantId);
  for (const go of list) go();
}

/** The server stops: everybody gets their answer now. */
export function wakeEverybody() {
  closing = true;
  for (const id of [...waiting.keys()]) wake(id);
}

/** Resolves at the next change, or after `ms`. False: too many are waiting, ask again later. */
export async function waitForChange(tenantId: string, ms: number): Promise<boolean> {
  if (closing || open >= MOST) return false;
  open += 1;
  try {
    await new Promise<void>((resolve) => {
      let list = waiting.get(tenantId);
      if (!list) waiting.set(tenantId, (list = new Set()));
      const timer = setTimeout(() => { list.delete(go); if (!list.size && waiting.get(tenantId) === list) waiting.delete(tenantId); resolve(); }, ms);
      // A moment more, so changes that belong together arrive together.
      const go = () => { clearTimeout(timer); setTimeout(resolve, 60); };
      list.add(go);
    });
  } finally {
    open -= 1;
  }
  return true;
}
