import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// What Google may read: the public pages. Dashboards, customers' Wi-Fi pages and private links stay out.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/api/shop/image"], disallow: ["/api/", "/dashboards", "/super-admin", "/agent-portal", "/portal", "/v/", "/app", "/set-password", "/forgot-password", "/shop/cart", "/shop/account", "/learn/account"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
