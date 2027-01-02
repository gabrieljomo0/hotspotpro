// New features the super admin releases to businesses (Platform Admin → New features).
// Until released, a feature shows only in the super admin's own business and in testing accounts; released, every business has it.
// Keep the keys in step with backend/src/server/features.ts.
import { useSyncExternalStore } from "react";
import type { Me } from "./useMe";

/** One thing to try yourself on the live site before releasing. */
export type TestStep = { id: string; text: string; href?: string };

export type FeatureKey = "virtual-gateway" | "analysis" | "marketing" | "client-sites" | "isp-subscription" | "arkesel-sms" | "network-map" | "tplink-cudy" | "found-aps" | "ip-binding" | "rewards" | "voucher-move" | "running-out" | "device-page" | "slow-down" | "more-sms" | "buy-sms" | "invoices" | "portal-ads" | "buyer-sms";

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
    key: "invoices",
    name: "Invoices",
    about: "Invoices: installers and businesses make invoices for their own customers, with their own name, logo and phone numbers, and items picked from the Shop. Releasing it also puts Create invoice on the landing page.",
    tryHref: "/dashboards/invoices",
    paths: ["/dashboards/invoices"],
    steps: [
      { id: "details", text: "Fill in your own details, with a logo.", href: "/dashboards/invoices" },
      { id: "make", text: "Make an invoice: pick two items from the Shop, type one of your own, and give a discount." },
      { id: "send", text: "Download the PDF, print it, and send it to yourself on WhatsApp." },
      { id: "phone", text: "Do the same on your phone." },
    ],
  },
  {
    key: "portal-ads",
    name: "Adverts on the captive portal",
    about: "Settings → Adverts: a business shows its own adverts on its login pages, on all routers or some. HotspotPro's adverts show there only when the owner accepts them.",
    tryHref: "/dashboards/settings/adverts",
    paths: ["/dashboards/settings/adverts"],
    steps: [
      { id: "own", text: "Add an advert with a picture, then open the login page on a phone.", href: "/dashboards/settings/adverts" },
      { id: "accept", text: "Post an advert to the captive portals. It must not show until you accept HotspotPro adverts on that page.", href: "/super-admin/announcements" },
    ],
  },
  {
    key: "buyer-sms",
    name: "Texts to online buyers",
    about: "Settings → Messages & alerts: a business writes the text its online buyers get and asks for its own sender name. You create the name at your SMS company and approve it under Requests.",
    tryHref: "/dashboards/settings/sms",
    paths: [],
    steps: [
      { id: "ask", text: "In your own business, write a message, type a sender name and save.", href: "/dashboards/settings/sms" },
      { id: "approve", text: "Create the name at Arkesel, wait until Arkesel accepts it, then approve it.", href: "/super-admin/requests" },
      { id: "buy", text: "Buy a small voucher online with your own phone. The text should come from that name." },
    ],
    checkedOnTestCopy: ["Asking, approving, a refused name falling back to the usual sender, and the switch, against a stand-in for Arkesel"],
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
  {
    key: "more-sms",
    name: "More SMS companies",
    about: "Settings → SMS: a business can choose BulkClix, BulkSMS Nigeria, InTouch, Keccel, UGSMS, Pandora SMS or JulySMS. Your own platform texts can use them already (Message setup).",
    tryHref: "/dashboards/settings",
    paths: [],
    steps: [
      { id: "connect", text: "Connect your own account with one of them and send yourself a test.", href: "/super-admin/message-setup" },
      { id: "voucher", text: "In your own business, send a voucher by SMS and check it arrives." },
    ],
    checkedOnTestCopy: ["What is sent to each company, a refusal, a page that is down and missing keys, against stand-in answers. No real text was sent"],
  },
  {
    key: "buy-sms",
    name: "Buy SMS",
    about: "Settings → Messages & alerts: a business with no SMS company of its own buys SMS from you with Mobile Money or card, and its texts go out through your account.",
    tryHref: "/dashboards/settings/sms",
    paths: [],
    steps: [
      { id: "account", text: "Connect your own SMS account and send yourself a test.", href: "/super-admin/message-setup" },
      { id: "price", text: "Set your bundles and their prices, under SMS for businesses.", href: "/super-admin/message-setup" },
      { id: "give", text: "Give a testing account a few SMS, open it, and send a voucher by SMS. It should arrive, and the number left should go down." },
      { id: "buy", text: "In the testing account, buy the smallest bundle with your own Mobile Money. The SMS should be added within a minute." },
    ],
    checkedOnTestCopy: ["Buying, counting long texts, a refused text costing nothing and running out, against a stand-in Paystack and SMS company. No real money or text was sent"],
  },
  {
    key: "network-map",
    name: "Network Map",
    about: "Configuration → Network Map: every port of a router drawn with the access points, links and switches on it, the people on each, and what is off.",
    tryHref: "/dashboards/configuration/network-map",
    paths: ["/dashboards/configuration/network-map"],
    steps: [
      { id: "ports", text: "Open the map of a real MikroTik in your own business. Within a minute its ports should show, lit where a cable is plugged in.", href: "/dashboards/configuration/network-map" },
      { id: "people", text: "Join the Wi-Fi of one access point with your phone and sign in. You should appear on that access point." },
      { id: "link", text: "Plug a point-to-point link with two access points into one port. Check the arrows, and correct one if it is wrong (tap the device)." },
      { id: "exact", text: "Paste the command on each MikroTik access point behind the link, and check that each shows its own people." },
      { id: "off", text: "Pull the power of an access point. It should turn red within about five minutes, and be in the list of changes." },
      { id: "speed", text: "Check the router's processor on its page: it should stay about the same as before." },
      { id: "phone", text: "Open the map on your phone." },
    ],
    checkedOnTestCopy: [
      "One access point on a port, and a link with two access points of the same name behind it",
      "People are never split by guessing, lost or counted twice (1,500 made-up networks)",
      "A link that is off, what is cut off behind it, an unplugged port, and a router that is offline",
    ],
  },
  {
    key: "tplink-cudy",
    name: "TP-Link and Cudy",
    about: "Routers → Add router: TP-Link Omada gateways and access points, one TP-Link access point alone, and Cudy routers and access points, all using your HotspotPro login page.",
    tryHref: "/dashboards/configuration/routers",
    paths: ["/dashboards/configuration/routers/tp-link", "/dashboards/configuration/routers/cudy"],
    steps: [
      { id: "tplink", text: "Add your own TP-Link gateway or access point and do the steps on its Setup tab.", href: "/dashboards/configuration/routers/tp-link" },
      { id: "cudy", text: "Add your own Cudy router or access point and do the steps on its Setup tab.", href: "/dashboards/configuration/routers/cudy" },
      { id: "login", text: "On each, join the WiFi with your phone. Your login page should open; sign in with a voucher and browse." },
      { id: "limits", text: "Use a voucher with a short time. The phone should lose the internet when it runs out." },
      { id: "map", text: "Open the device's Network Map. You should be on it." },
      { id: "phone", text: "Open its pages on your phone." },
    ],
    checkedOnTestCopy: [
      "A voucher login the way each device does it: Omada controller, one TP-Link access point alone, and Cudy with its scrambled password",
      "Each customer is counted under the right device and shows on its Network Map",
      "A wrong Cudy secret and a disconnected device let nobody in",
    ],
  },
  {
    key: "found-aps",
    name: "Access points found by themselves",
    about: "Cudy, TP-Link and other access points plugged into a MikroTik show on its map and on Access Points with nothing typed in. Also: let one skip the login page, your own photo of it, and setup tips. Needs Network Map.",
    tryHref: "/dashboards/configuration/access-points",
    paths: [],
    steps: [
      { id: "plug", text: "Plug an access point into your own MikroTik. Within about a minute it should be in \"Found by itself\".", href: "/dashboards/configuration/access-points" },
      { id: "map", text: "Tap it. The map should show it on the right port, with your phone on it once you sign in." },
      { id: "allow", text: "Tick \"Let it skip the login page\". Its maker's app should reach it, and your phone must still get the login page." },
      { id: "off", text: "Leave it on for ten minutes, then unplug it. It should turn red within about five minutes." },
      { id: "photo", text: "Add your own photo of it from your phone." },
      { id: "not-mine", text: "If something that is not yours is listed, press \"Not mine\". It should stay away." },
    ],
    checkedOnTestCopy: [
      "A Cudy and a TP-Link access point that never announce themselves, on the right ports with their customers",
      "A customer's own TP-Link stick is not mistaken for an access point once they sign in",
      "Only the device you let through skips the login page",
      "Switched off: nothing is found by its maker, and nothing skips the login page",
    ],
  },
  {
    key: "ip-binding",
    name: "IP Binding",
    about: "Configuration → IP Binding: let a device like a printer or TV online without a voucher, or block one, on the MikroTik it is on.",
    tryHref: "/dashboards/configuration/ip-binding",
    paths: ["/dashboards/configuration/ip-binding"],
    steps: [
      { id: "free", text: "Join your own Wi-Fi with a phone, pick it here and save with \"No login needed\". It should go online without a voucher within about ten seconds.", href: "/dashboards/configuration/ip-binding" },
      { id: "blocked", text: "Change it to \"Blocked\". It should lose the internet and not get the login page." },
      { id: "removed", text: "Remove it. The login page should open on it again." },
      { id: "others", text: "Check that another phone still has to sign in the whole time." },
    ],
    checkedOnTestCopy: [
      "Only the devices in the list are put on their own router, and one taken off or past its end date leaves it",
      "Agents cannot see or change the list",
    ],
  },
  {
    key: "rewards",
    name: "Reward vouchers",
    about: "Customers who buy again earn a free voucher: after a number of vouchers, or a percentage of what they pay. The login page knows their phone and offers it by itself.",
    tryHref: "/dashboards/settings/loyalty",
    paths: [],
    steps: [
      { id: "early", text: "Give it to your own business first, under Early access here. The login page only uses it for businesses that have it." },
      { id: "rules", text: "Choose how customers earn and the free package, and switch the programme on. Use 2 vouchers for the test.", href: "/dashboards/settings/loyalty" },
      { id: "earn", text: "Use two paid vouchers, one after the other, on one phone. The login page should show how far it is after the first." },
      { id: "take", text: "Open the login page again on that phone and tap \"Use my free voucher\". It should go online." },
      { id: "others", text: "Type that free voucher on another phone. It should be refused." },
    ],
    checkedOnTestCopy: [
      "Each paid voucher counts once, for the phone that first used it. Free and trial vouchers do not count",
      "The free voucher only works on the phone that earned it, and asking twice gives the same one",
    ],
  },
  {
    key: "voucher-move",
    name: "Voucher on a new phone",
    about: "A customer can carry on with the same voucher on another phone: after logging out on the first, with the move code or phone number, or when the business allows it for a lost phone. The old phone is signed out.",
    tryHref: "/dashboards/vouchers",
    paths: [],
    steps: [
      { id: "early", text: "Give it to your own business first, under Early access here." },
      { id: "code", text: "Sign in with a voucher on phone A and note the move code on the page with the voucher details." },
      { id: "move", text: "Type the voucher on phone B, then the move code. B should go online and A should be signed out." },
      { id: "wrong", text: "Type the voucher on a third phone with a wrong code. It should be refused." },
      { id: "lost", text: "Open the voucher and press \"Allow another phone\", then type it on another phone without a code. It should go online.", href: "/dashboards/vouchers" },
    ],
    checkedOnTestCopy: [
      "Someone who only knows the voucher code is still refused",
      "Five tries an hour, and three moves for each voucher unless the business allows more",
    ],
  },
  {
    key: "running-out",
    name: "Running out: top up and auto renew",
    about: "A customer whose time or data is about to finish sees it on their phone, with Top up and Buy more. Customers who buy online can choose auto renew: the payment request comes by itself and the same voucher carries on.",
    tryHref: "/dashboards/settings/running-out",
    paths: ["/dashboards/settings/running-out"],
    steps: [
      { id: "early", text: "Give it to your own business first, under Early access here." },
      { id: "warn", text: "Sign in on a phone with a short voucher (1 hour). When little is left the login page should open by itself with the message." },
      { id: "nothing", text: "Do nothing on that page. The phone should be back online within about a minute." },
      { id: "topup", text: "Press Top up and pay a small package for real. The same voucher should get more time and the phone stay online." },
      { id: "auto", text: "Buy online with Auto renew ticked. When little is left the payment request should come to your phone." },
    ],
    checkedOnTestCopy: [
      "Nobody is told twice about the same end, and nothing is added before it is paid",
      "Two payment requests not approved: auto renew goes off by itself",
    ],
  },
  {
    key: "device-page",
    name: "Open device page",
    about: "On the network map, tap an access point, switch or gateway behind a MikroTik and open its own settings page from anywhere, any make, without its maker's cloud. It goes through the router's secure connection and closes by itself.",
    tryHref: "/dashboards/configuration/network-map",
    paths: [],
    steps: [
      { id: "remote", text: "Use a MikroTik that is online with remote access on." },
      { id: "open", text: "On your phone's own data (not the site's Wi-Fi), tap an access point on the map and press Open device page. Its login page should open in a new tab.", href: "/dashboards/configuration/network-map" },
      { id: "sign-in", text: "Sign in with the device's own password and look through its pages. Change something small, save it, and check that it stayed." },
      { id: "makes", text: "Try one device of each make you use (Ruijie, TP-Link, Cudy, MikroTik)." },
      { id: "off", text: "Switch remote access off on the router. The open page should stop working at once." },
    ],
    checkedOnTestCopy: [
      "Only the browser that opened it can see the page, and a copied link does not work twice",
      "It closes after half an hour without use, or two hours at most",
    ],
  },
  {
    key: "slow-down",
    name: "Slow down after the data",
    about: "A Time + data package can go on at a slow speed when its data is used up, instead of stopping, until its time ends. The router does it by itself.",
    tryHref: "/dashboards/packages/create",
    paths: [],
    steps: [
      { id: "make", text: "Make a package with Time + data: 1 hour, 50 MB, When data is used up: Slow down to 1 Mbps. Then make a voucher from it.", href: "/dashboards/packages/create" },
      { id: "use", text: "Sign in with it on a phone and use more than 50 MB, for example with a video. The internet may stop for a moment and then go on, slower." },
      { id: "no-login", text: "The phone should not have to type the voucher again. If it does, tell HotspotPro which router model it is." },
      { id: "topup", text: "Top up that voucher's data (Active Users → the customer). It should be fast again." },
      { id: "end", text: "When the hour is over the internet should stop and the login page open, as before." },
      { id: "others", text: "Check that a package without it still stops when its data is used up." },
    ],
    checkedOnTestCopy: [
      "The login server and the lines sent to the router were tested, not a real MikroTik",
    ],
  },
];

/** This business has it: released, given early, or it is a testing account. */
export const isReleased = (me: Me | null | undefined, key: FeatureKey) => !!me?.features?.includes(key);
/** Not released yet, shown here only to test it. */
export const isTesting = (me: Me | null | undefined, key: FeatureKey) => !!me?.testing?.includes(key);
/** May be used here: this business has it, or it is a place for testing. */
export const canUse = (me: Me | null | undefined, key: FeatureKey) => isReleased(me, key) || isTesting(me, key);

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/** The feature a page belongs to, if any. Data Usage is already released on its own. */
export function featureOfPath(path: string): Feature | null {
  if (under(path, "/dashboards/analytics/data-usage")) return null;
  // Where people apply as a certified installer: the public site sends them there.
  if (under(path, "/dashboards/client-sites/certified")) return null;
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
