// New features the super admin releases to businesses (Platform Admin → New features).
// Until released, only the super admin sees a feature (menu, pages and agent views); released, every business does.
// Keep the keys in step with backend/src/server/features.ts.
import type { Me } from "./useMe";

export type FeatureKey = "virtual-gateway" | "analysis" | "marketing" | "client-sites";

export type Feature = {
  key: FeatureKey;
  name: string;
  about: string;
  /** Where to open it to test it. */
  tryHref: string;
  /** Whole sidebar sections that belong to it. */
  sections?: string[];
  /** Pages that belong to it (and everything under them). */
  paths: string[];
};

export const FEATURES: Feature[] = [
  {
    key: "virtual-gateway",
    name: "Virtual Gateway",
    about: "Configuration → Virtual Gateway: run a hotspot with access points and routers of any brand, with HotspotPro as the gateway.",
    tryHref: "/dashboards/configuration/virtual-gateway",
    paths: ["/dashboards/configuration/virtual-gateway"],
  },
  {
    key: "analysis",
    name: "Analysis",
    about: "Charts and usage reports across routers and packages (Data Usage is already out).",
    tryHref: "/dashboards/analytics",
    sections: ["Analysis"],
    paths: ["/dashboards/analytics"],
  },
  {
    key: "marketing",
    name: "Marketing",
    about: "Point of sale, orders, marketing transactions, top sellers and reports.",
    tryHref: "/dashboards/point-of-sale",
    sections: ["Marketing"],
    paths: ["/dashboards/point-of-sale", "/dashboards/orders", "/dashboards/marketing-transactions", "/dashboards/top-sellers", "/dashboards/reports"],
  },
  {
    key: "client-sites",
    name: "Client Sites",
    about: "Businesses an installer sets up and manages for their clients.",
    tryHref: "/dashboards/client-sites",
    sections: ["Client Sites"],
    paths: ["/dashboards/client-sites"],
  },
];

/** Released to every business. */
export const isReleased = (me: Me | null | undefined, key: FeatureKey) => !!me?.features?.includes(key);
/** This person may use it: released, or they are the super admin testing it. */
export const canUse = (me: Me | null | undefined, key: FeatureKey) => !!me?.super || isReleased(me, key);

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/** The feature a page belongs to, if any. Data Usage is already released on its own. */
export function featureOfPath(path: string): Feature | null {
  if (under(path, "/dashboards/analytics/data-usage")) return null;
  return FEATURES.find((f) => f.paths.some((base) => under(path, base))) ?? null;
}
export const featureOfSection = (title: string) => FEATURES.find((f) => f.sections?.includes(title)) ?? null;
export const featureOfHref = (href: string | undefined) => (href ? featureOfPath(href) : null);
