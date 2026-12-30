// Opening a dashboard from super admin: every business in a tab of its own (the same business again comes back
// to its own tab), so super admin and the other dashboards stay as they were. See lib/tabView.ts.

import { OWN, withView } from "@/lib/tabView";
import { api } from "./ui";

export const DASHBOARD_TAB = "hotspotpro-dashboard";

/** tenantId null: the super admin's own business. */
export async function openDashboard(tenantId: string | null, path = "/dashboards") {
  // The tab has to open during the click itself, or the browser blocks it as a pop-up.
  const url = withView(path, tenantId ?? OWN);
  if (!tenantId) return openOwn(url);
  const tab = window.open(url, `${DASHBOARD_TAB}-${tenantId}`);
  try {
    await api("/api/super/view", { method: "POST", body: JSON.stringify({ tenantId, tab: true }) });
  } catch (e) {
    tab?.close();
    throw e;
  }
  if (!tab) return window.location.assign(url); // pop-ups are blocked: open it here
  tab.focus();
}

/** Their own business: an older whole-browser choice has to end before the page loads, or it would show a client. */
async function openOwn(url: string) {
  const tab = window.open("", `${DASHBOARD_TAB}-own`);
  const fresh = tab?.location.href === "about:blank";
  if (tab && fresh) tab.document.body.textContent = "Opening your dashboard…";
  try {
    await api("/api/super/view", { method: "DELETE" });
  } catch (e) {
    if (fresh) tab?.close();
    throw e;
  }
  if (!tab || tab.closed) return window.location.assign(url);
  tab.location.assign(url);
  tab.focus();
}
