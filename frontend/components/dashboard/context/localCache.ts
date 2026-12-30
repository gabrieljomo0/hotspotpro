// The browser keeps a cached copy of the saved data (localStorage). It must never be shown to,
// or uploaded for, a DIFFERENT account, so it is cleared whenever the signed-in person (or the
// business being viewed) changes: on sign-in, sign-up, sign-out and "View as".

import { tabStore } from "@/lib/tabView";

const SCOPE_KEY = "hotspotpro-scope"; // deliberately without the "hotspotpro:" prefix so a purge keeps it

export function purgeLocalCache() {
  try {
    Object.keys(window.localStorage).filter((k) => k.startsWith("hotspotpro:")).forEach((k) => window.localStorage.removeItem(k));
    window.localStorage.removeItem(SCOPE_KEY);
    // A tab the super admin opened for another business keeps its copy to itself (lib/tabView.ts).
    Object.keys(window.sessionStorage).filter((k) => k.startsWith("hotspotpro:v")).forEach((k) => window.sessionStorage.removeItem(k));
    window.sessionStorage.removeItem(SCOPE_KEY);
  } catch {
    // Storage blocked: nothing cached to clear.
  }
}

/** Safety net: if the data on the server belongs to a different scope than the cached copy, clear it and reload once. */
export function checkCacheScope(scope: string | undefined): boolean {
  if (!scope) return false;
  try {
    const store = tabStore();
    const stored = store.getItem(SCOPE_KEY);
    if (stored === scope) return false;
    const hadCache = Object.keys(store).some((k) => k.startsWith("hotspotpro:v"));
    store.setItem(SCOPE_KEY, scope);
    if (stored !== null || hadCache) {
      purgeLocalCache();
      store.setItem(SCOPE_KEY, scope);
      return true; // the caller reloads so nothing stale stays in memory
    }
  } catch {
    // ignore
  }
  return false;
}
