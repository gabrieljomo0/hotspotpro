// Which business THIS tab has open for the super admin. Each opened business has a tab of its own: the address
// it opens with says which (?as=<id>), the tab remembers it, and every call it makes to the server names it. So
// super admin, their own dashboard and several clients can be open side by side without changing each other.
// The server listens to it only for a super admin (backend/src/server/auth.ts).

const KEY = "hotspotpro-view"; // no "hotspotpro:" prefix, so clearing the cached data keeps it
const PARAM = "as";
/** ?as=own: back to the super admin's own business in this tab. */
export const OWN = "own";
const HEADER = "x-hsp-view";
/** Pages and files that belong to the business of the tab they are opened from. */
const FOLLOWS = /^\/(dashboards|agent-portal|portal|api)(\/|$)/;

function readView(): string | null {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/super-admin")) return null;
  try {
    const asked = new URLSearchParams(window.location.search).get(PARAM);
    const had = window.sessionStorage.getItem(KEY);
    if (asked === OWN) {
      window.sessionStorage.removeItem(KEY);
      return null;
    }
    if (asked && asked !== had) {
      // The tab starts on another business: nothing of the one before stays in it.
      Object.keys(window.sessionStorage).filter((k) => k.startsWith("hotspotpro:v")).forEach((k) => window.sessionStorage.removeItem(k));
      window.sessionStorage.setItem(KEY, asked);
    }
    return asked || had;
  } catch {
    return null; // storage blocked
  }
}

const view = readView();

/** The business this tab was opened for, or null (own business, or not a super admin's tab). */
export const tabView = () => view;

/** Where this tab keeps its copy of the saved data: apart from the other tabs when it shows another business. */
export const tabStore = (): Storage => (view ? window.sessionStorage : window.localStorage);

export function forgetTabView() {
  try { window.sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** The same address, naming the business (needed where a header cannot be sent: a new tab, a picture). */
export function withView(path: string, id: string | null = view) {
  if (!id) return path;
  const [rest, hash] = path.split("#");
  return `${rest}${rest.includes("?") ? "&" : "?"}${PARAM}=${encodeURIComponent(id)}${hash ? `#${hash}` : ""}`;
}

/** Leave the client: close this tab when super admin is still open behind it, else go there in this tab. */
export function backToSuperAdmin() {
  forgetTabView();
  if (window.opener && !window.opener.closed) {
    try { window.opener.focus(); } catch { /* it comes forward by itself when this tab closes */ }
    window.close();
  }
  window.location.assign("/super-admin/businesses");
}

if (view) {
  const plain = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return plain(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(HEADER, view);
    return plain(input, { ...init, headers });
  };
  // A link opened in a new tab (Ctrl+click, the right-click menu, or one that always does) stays with this business.
  const mark = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.origin !== window.location.origin || !FOLLOWS.test(a.pathname)) return;
    if (!new URLSearchParams(a.search).has(PARAM)) a.setAttribute("href", withView(a.pathname + a.search + a.hash));
  };
  for (const kind of ["pointerdown", "contextmenu", "focusin"]) document.addEventListener(kind, mark, true);
}
