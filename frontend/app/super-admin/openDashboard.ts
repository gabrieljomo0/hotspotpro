// Opening a dashboard from super admin: always in one extra tab, so super admin stays where it was. Which
// business is open is remembered for the whole browser, so the next one opens in that same tab and two
// businesses are never on screen (and never mixed) at once.

import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { api } from "./ui";

export const DASHBOARD_TAB = "hotspotpro-dashboard";

/** tenantId null: the super admin's own business. */
export async function openDashboard(tenantId: string | null, path = "/dashboards") {
  // The tab has to open during the click itself, or the browser blocks it as a pop-up.
  const tab = window.open("", DASHBOARD_TAB);
  const fresh = tab?.location.href === "about:blank";
  if (tab && fresh) {
    tab.document.title = "Opening…";
    tab.document.body.textContent = "Opening the dashboard…";
  }
  try {
    await api("/api/super/view", tenantId ? { method: "POST", body: JSON.stringify({ tenantId }) } : { method: "DELETE" });
  } catch (e) {
    if (fresh) tab?.close();
    throw e;
  }
  purgeLocalCache(); // never mix this business's data with another's cached copy
  if (!tab || tab.closed) return window.location.assign(path); // pop-ups are blocked: open it here
  tab.location.assign(path);
  tab.focus();
}
