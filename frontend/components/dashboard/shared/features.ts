// New features the super admin releases to businesses (Platform Admin → New features).
// Until released, only the super admin sees a feature (menu, pages and agent views); released, every business does.
// Keep the keys in step with backend/src/server/features.ts.
import { useSyncExternalStore } from "react";
import type { Me } from "./useMe";

/** One thing to try yourself on the live site before releasing. */
export type TestStep = { id: string; text: string; href?: string };

export type FeatureKey = "virtual-gateway" | "analysis" | "marketing" | "client-sites" | "isp-subscription" | "arkesel-sms";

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
  /** What to try yourself, for real, before releasing it. */
  steps: TestStep[];
  /** What was already checked on the local test copy before it went live (hidden). */
  checkedOnTestCopy?: string[];
};

const LOOK_STEPS: TestStep[] = [
  { id: "open-pages", text: "Open every page of it in your own business and check the numbers match your real data." },
  { id: "phone", text: "Open the same pages on your phone." },
  { id: "preview", text: "Turn on \"See it as owners will\" and look through it once more." },
];

export const FEATURES: Feature[] = [
  {
    key: "virtual-gateway",
    name: "Virtual Gateway",
    about: "Configuration → Virtual Gateway: run a hotspot with access points and routers of any brand, with HotspotPro as the gateway.",
    tryHref: "/dashboards/configuration/virtual-gateway",
    paths: ["/dashboards/configuration/virtual-gateway"],
    steps: [
      { id: "create", text: "In your own business, add a virtual gateway (Configuration → Virtual Gateway → Add).", href: "/dashboards/configuration/virtual-gateway/create" },
      { id: "plug-in", text: "Plug in one of your own access points or routers on its page: pick the brand, type its MAC." },
      { id: "setup", text: "Do the setup steps shown for that brand on the real device." },
      { id: "package", text: "Give a package the gateway (Packages → the package → tick the gateway), then make a voucher for it.", href: "/dashboards/packages" },
      { id: "login", text: "Join that WiFi with your phone. The login page should open; log in with the voucher and browse." },
      { id: "lights", text: "Back on the gateway page: the device's cable should light up as Serving, and you should be in Active Users." },
      { id: "agent", text: "Put one of your agents on the gateway (Agents → the agent → Router), open their agent dashboard, sell a voucher and use it.", href: "/dashboards/agents" },
      { id: "old-routers", text: "Check your MikroTik / Ruijie routers still work as before: log in with a voucher on one of them." },
      { id: "preview", text: "Turn on \"See it as owners will\" and go through the gateway pages once more." },
    ],
    checkedOnTestCopy: [
      "Old cloud-gateway addresses forward to Virtual Gateway",
      "Five devices plugged in (Omada, Reyee, MikroTik cAP, UniFi, Cudy router); a repeated MAC is refused",
      "A customer login through an Omada access point was accepted; its cable showed Serving and 1 customer online",
      "Setup steps show for every brand",
      "Access Points and Routers pages don't show gateway devices",
      "The MikroTik login page still works",
      "Hidden from a business owner (no menu item, Coming soon page); shown to you with a Testing tag",
      "Released: owners see it; taken back: hidden again",
      "401 automatic server checks passed",
    ],
  },
  {
    key: "analysis",
    name: "Analysis",
    about: "Charts and usage reports across routers and packages (Data Usage is already out).",
    tryHref: "/dashboards/analytics",
    sections: ["Analysis"],
    paths: ["/dashboards/analytics"],
    steps: LOOK_STEPS,
  },
  {
    key: "marketing",
    name: "Marketing",
    about: "Point of sale, orders, marketing transactions, top sellers and reports.",
    tryHref: "/dashboards/point-of-sale",
    sections: ["Marketing"],
    paths: ["/dashboards/point-of-sale", "/dashboards/orders", "/dashboards/marketing-transactions", "/dashboards/top-sellers", "/dashboards/reports"],
    steps: LOOK_STEPS,
  },
  {
    key: "client-sites",
    name: "Client Sites",
    about: "Businesses an installer sets up and manages for their clients.",
    tryHref: "/dashboards/client-sites",
    sections: ["Client Sites"],
    paths: ["/dashboards/client-sites"],
    steps: LOOK_STEPS,
  },
  {
    key: "isp-subscription",
    name: "ISP Subscription",
    about: "Revenue → ISP Subscription: a business pays its Starlink through HotspotPro with MoMo or a card, with reminders and automatic renewal. Also needs Super admin → ISP subscriptions switched on.",
    tryHref: "/dashboards/isp-subscription",
    paths: ["/dashboards/isp-subscription"],
    steps: [
      { id: "switch", text: "Switch ISP subscriptions on and set the fee (Super admin → ISP subscriptions).", href: "/super-admin/isp" },
      { id: "add", text: "In your own business, add your Starlink: account number, monthly bill, next bill date.", href: "/dashboards/isp-subscription" },
      { id: "pay", text: "Pay 1 month with your own MoMo. The total should be the bill plus the fee." },
      { id: "forward", text: "Pay Starlink for it, then mark it paid (Super admin → ISP subscriptions). You should get the text.", href: "/super-admin/isp" },
      { id: "phone", text: "Open the page on your phone." },
    ],
    checkedOnTestCopy: [
      "Adding a Starlink checks the account number, phone, bill and date",
      "Total = bill × months + the fee",
      "A payment is applied once, moves the next bill date on and waits to be paid to Starlink",
      "Reminder steps: 7, 3, 1 days before, on the day, then daily for 14 days",
    ],
  },
  {
    key: "arkesel-sms",
    name: "Arkesel SMS",
    about: "Settings → SMS: a business can choose Arkesel as its SMS company. Your own platform texts can use Arkesel already (Message setup).",
    tryHref: "/dashboards/settings",
    paths: [],
    steps: [
      { id: "connect", text: "Connect your own Arkesel account and send yourself a test.", href: "/super-admin/message-setup" },
      { id: "voucher", text: "In your own business, send a voucher by SMS and check it arrives." },
    ],
    checkedOnTestCopy: ["Sending, a wrong key, an empty balance and a wrong number, against a stand-in for Arkesel"],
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

// "See it as owners will": the super admin hides the Testing tags and notes on this browser, to look at a
// feature exactly as business owners will once it is released. Nothing changes for anyone else.
const PREVIEW_KEY = "hotspotpro:preview-as-owner";
const listeners = new Set<() => void>();
export function setOwnerPreview(on: boolean) {
  if (on) localStorage.setItem(PREVIEW_KEY, "1");
  else localStorage.removeItem(PREVIEW_KEY);
  listeners.forEach((l) => l());
}
export function useOwnerPreview(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => localStorage.getItem(PREVIEW_KEY) === "1",
    () => false,
  );
}
