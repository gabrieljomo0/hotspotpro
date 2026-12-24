import { cookies } from "next/headers";

// The login page's settings, read on the server before the page is sent. The page then arrives in the
// owner's own theme at once, instead of opening in the standard one and changing a moment later.
// Null (backend slow or away): the page asks for them itself.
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
  try {
    const cookie = (await cookies()).toString();
    const response = await fetch(`${BACKEND}/api/portal/config?${query}`, { cache: "no-store", headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const config = (await response.json()) as PortalConfig;
    return Array.isArray(config.packages) ? config : null;
  } catch {
    return null;
  }
}
