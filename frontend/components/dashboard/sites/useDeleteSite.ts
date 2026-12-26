"use client";

// Deleting a site from the list or from its own page: the warning first, then the server moves what the site
// held to its routers, and the page gets the changed lists.

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { refreshNow } from "@/components/dashboard/context/syncClient";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function useDeleteSite() {
  const { businessLocations, routers, accessPoints, showToast } = useDashboard();

  return async function deleteSite(id: string): Promise<boolean> {
    const site = businessLocations.find((s) => s.id === id);
    if (!site) return false;
    const own = routers.filter((r) => r.siteId === id).length;
    const aps = accessPoints.filter((a) => a.siteId === id).length;
    const kept = [own ? many(own, "router") : "", aps ? many(aps, "access point") : ""].filter(Boolean).join(" and ");
    const ok = await askConfirm(
      `Delete the site "${site.name}"? ${kept ? `Its ${kept} stay and are no longer on a site.` : "Nothing is on this site."}${own && !site.enabled ? " This site is switched off; its routers work again once it is deleted." : ""} This can't be undone.`,
      "Delete site",
    );
    if (!ok) return false;
    const r = await fetch("/api/sites/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    if (!r?.ok) {
      const body = (await r?.json().catch(() => null)) as { message?: string } | null;
      showToast(body?.message ?? "The site could not be deleted. Try again.");
      return false;
    }
    await refreshNow();
    showToast(`"${site.name}" deleted.`);
    return true;
  };
}
