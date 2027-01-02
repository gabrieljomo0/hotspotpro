import { cookies } from "next/headers";

// The login page's settings, read on the server before the page is sent. The page then arrives in the
// owner's own theme at once, instead of opening in the standard one and changing a moment later.
// Null (backend slow or away): the page asks for them itself.
import { fromWebsite } from "./site";

const BACKEND = (process.env.HOTSPOTPRO_BACKEND_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

export type PortalConfig = Record<string, unknown>;
type Params = Record<string, string | string[] | undefined>;

export async function loadPortalConfig(params: Params): Promise<PortalConfig | null> {
  const one = (name: string) => { const v = params[name]; return Array.isArray(v) ? v[0] : v; };
  const query = new URLSearchParams();
  const router = one("router");
  const token = one("rt");
  if (router) query.set("router", router);
  if (token) query.set("rt", token);
  if (!router && !token) return null;
  const cookie = (await cookies()).toString();
  // Everyone who joins the Wi-Fi in the same few seconds gets one and the same answer: a crowd asks the backend once.
  if (!cookie.includes("hotspotpro_session")) {
    const key = query.toString();
    const now = Date.now();
    const had = recent.get(key);
    if (had && now - had.at < KEEP_MS) return had.answer;
    const answer = ask(key, "");
    recent.set(key, { at: now, answer });
    // A backend that was away is asked again by the next visitor.
    void answer.then((config) => { if (!config && recent.get(key)?.answer === answer) recent.delete(key); });
    if (recent.size > 500) for (const [k, v] of recent) if (now - v.at >= KEEP_MS || recent.size > 1000) recent.delete(k);
    return answer;
  }
  // Opened from a business the super admin is in (lib/tabView.ts).
  const as = one("as");
  if (as) query.set("as", as);
  return ask(query.toString(), cookie);
}

const KEEP_MS = 5000;
const recent = new Map<string, { at: number; answer: Promise<PortalConfig | null> }>();

async function ask(query: string, cookie: string): Promise<PortalConfig | null> {
  try {
    const response = await fetch(`${BACKEND}/api/portal/config?${query}`, { cache: "no-store", headers: { ...fromWebsite(), ...(cookie ? { cookie } : {}) }, signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const config = (await response.json()) as PortalConfig;
    return Array.isArray(config.packages) ? config : null;
  } catch {
    return null;
  }
}
