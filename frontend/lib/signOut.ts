import { forgetTabView } from "@/lib/tabView";
import { purgeLocalCache } from "@/components/dashboard/context/localCache";

/** Query flag the landing page looks for right after a sign-out. */
export const SIGNED_OUT_FLAG = "signed-out";

/**
 * Sign out everywhere (dashboard, super admin, agent portal) the same way.
 * The page we leave is REPLACED in the browser history by the landing page, which then opens
 * the sign-in page. So after signing out, Back leads to the landing page, not to a dashboard
 * that would only bounce to sign-in again.
 */
export async function signOutAndLeave() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // leave regardless
  }
  purgeLocalCache();
  forgetTabView();
  window.location.replace(`/?${SIGNED_OUT_FLAG}=1`);
}

/**
 * Signed out by the site: nobody used it for 30 minutes, or the sign-in already ended elsewhere.
 * Goes straight to the sign-in page (replacing this page in the history, so Back does not return to it),
 * which says why and brings the person back here after they sign in.
 */
export async function signOutIdle(reason: "idle" | "signed-out", next: string) {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // leave regardless
  }
  purgeLocalCache();
  localStorage.removeItem("hotspotpro:last-active");
  const url = new URL("/login", window.location.origin);
  url.searchParams.set("reason", reason);
  if (next.startsWith("/")) url.searchParams.set("next", next);
  window.location.replace(url.toString());
}
