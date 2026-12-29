import type { MetadataRoute } from "next";

import { fromBackend, SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

// The list of pages Google is given. Pages the super admin switched off are left out.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [site, shop, isp] = await Promise.all([
    fromBackend<{ nav?: Record<string, boolean>; shopUrl?: string }>("/api/site"),
    fromBackend<{ open?: boolean; categories?: string[] }>("/api/shop"),
    fromBackend<{ landing?: boolean }>("/api/isp"),
  ]);
  const on = (key: string) => site?.nav?.[key] === true;
  const page = (path: string, priority: number) => ({ url: `${SITE_URL}${path}`, priority });
  return [
    page("/", 1),
    page("/login", 0.8),
    ...(shop?.open && on("shop") && !site?.shopUrl ? [page("/shop", 0.9), ...(shop.categories ?? []).map((c) => page(`/shop?c=${encodeURIComponent(c)}`, 0.6))] : []),
    ...(on("plan") ? [page("/hotspot-plan", 0.8)] : []),
    ...(on("schoolghana") ? [page("/learn", 0.6)] : []),
    ...(on("installers") ? [page("/installers", 0.6)] : []),
    ...(on("reviews") ? [page("/reviews", 0.7)] : []),
    ...(on("team") ? [page("/team", 0.5)] : []),
    ...(isp?.landing ? [page("/isp", 0.6)] : []),
    page("/privacy", 0.2),
    page("/terms", 0.2),
  ];
}
