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
  window.location.replace(`/?${SIGNED_OUT_FLAG}=1`);
}
