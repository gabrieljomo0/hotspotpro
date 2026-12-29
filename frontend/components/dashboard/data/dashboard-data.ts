import type { LucideIcon } from "lucide-react";

import {
  Activity,
  Satellite,
  BarChart3,
  FileBarChart,
  Building2,
  Cloud,
  Banknote,
  CreditCard,
  FileText,
  Gift,
  LayoutDashboard,
  Network,
  Link2,
  Package,
  PartyPopper,
  Trash2,
  RadioTower,
  ReceiptText,
  Router,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  UserCog,
  UserPlus,
  Users,
  Wifi,
} from "lucide-react";

/* -------------------------------------------------------------------------- */
/*                                   TYPES                                    */
/* -------------------------------------------------------------------------- */

export type NavigationItem = {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  badge?: string;
  href?: string;
  /** Super admin only: a new feature not released to businesses yet (shown with a "Testing" tag). */
  testing?: boolean;
  // Draws a separator line under this item (used to split the top links
  // from the collapsible groups below).
  dividerAfter?: boolean;
};

export type NavigationGroup = {
  title: string;
  // Draws a separator line under the whole group.
  dividerAfter?: boolean;
  items: NavigationItem[];
};

export type QuickAction = {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  iconClass: string;
  href?: string;
};

export type StatisticCard = {
  title: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  iconClass: string;
  isNeutral?: boolean;
  href?: string;
};

export type ActiveUser = {
  phone: string;
  package: string;
  accessType: string;
  voucherUsername: string;
  voucherPassword: string;
  duration: string;
  timeSpent: string;
  timeLeft: string;
  dataUsed: string;
  dataLeft: string;
  expiresAt: string;
  status: string;
  deviceType?: string;
  macAddress?: string;
  /** From RADIUS accounting: bytes sent to the customer (download) and from them (upload). */
  bytesDown?: number;
  bytesUp?: number;
  /** The address the router gave this device. */
  ipAddress?: string;
  // Used by the per-router clean-up: which router the user is on, when they
  // were last seen, and when their remembered-device cookie was set.
  routerIp?: string;
  lastSeenMs?: number;
  cookieSetAtMs?: number;
};


export type RouterISPLink = {
  id: string;
  label: string;
  interface: string;
  connectionType: "DHCP" | "Static";
  gateway: string;
  /** Static only: this router's own address on the line, e.g. 41.10.0.2/24. */
  address?: string;
  dnsServers: string;
  healthCheckIp: string;
  allowRemovalFromBridge: boolean;
};

/** Ruijie device kinds: a Reyee EG gateway, a Reyee router, or a cloud-managed access point. */
export type RuijieKind = "gateway" | "router" | "ap";
export const RUIJIE_KINDS: Record<RuijieKind, { label: string; short: string; series: string }> = {
  gateway: { label: "Gateway", short: "Ruijie gateway", series: "Reyee EG series (e.g. EG105G, EG210G)" },
  router: { label: "Router", short: "Ruijie router", series: "Reyee routers (e.g. EW series)" },
  ap: { label: "Access point", short: "Ruijie access point", series: "Reyee access points managed in Ruijie Cloud" },
};

/** A device plugged into a Virtual Gateway. */
export type VgBrand = "omada" | "eap" | "ruijie" | "cudy" | "mikrotik" | "unifi" | "grandstream" | "openwrt" | "other";
export type VgDevice = {
  id: string;
  name: string;
  brand: VgBrand;
  kind: "ap" | "router";
  macAddress: string;
  model?: string;
  addedAt: string;
};

export type RouterInfo = {
  /** Set for devices that are not MikroTik: they run the login themselves and ask HotspotPro RADIUS (see routers/deviceBrands.ts). */
  vendor?: "Ruijie" | "TP-Link" | "Cudy" | "Cloud";
  /** Virtual Gateway (vendor "Cloud"), older gateways only: the one brand they were made for. New ones keep the brand on each device. */
  cloudBrand?: "omada" | "openwrt" | "other";
  /** Virtual Gateway: the access points and routers plugged into it (any brand). Not in the Access Points list. */
  vgDevices?: VgDevice[];
  /** Virtual Gateway, other brands: the access point's login address when it does not pass one. */
  cloudLoginUrl?: string;
  /** OpenWrt and Cudy: the CoovaChilli ("UAM") uamsecret (shared by HotspotPro and the access point). */
  chilliSecret?: string;
  /** Virtual Gateway: last time a customer opened the login through it / it asked HotspotPro RADIUS. */
  lastPortalAt?: string;
  lastActiveAt?: string;
  /** Virtual Gateway: when each access point (by MAC) last asked HotspotPro RADIUS. */
  apSeen?: Record<string, string>;
  /** Ruijie devices: the serial number (SN) on the label / in Ruijie Cloud. */
  serialNumber?: string;
  /** TP-Link and Cudy devices: which kind this is, and the MAC address on the label. */
  deviceKind?: string;
  deviceMac?: string;
  /** Ruijie devices: which kind this is (no value = "gateway", the first kind supported). */
  ruijieKind?: RuijieKind;
  name: string;
  ip: string;
  status: string;
  uptime: string;
  clients: number;
  /** Voucher names signed in on the router, reported on its check-in. */
  liveUsers?: string[];
  /** PPPoE usernames dialled in right now (reported by the router at check-in). */
  pppOnline?: string[];
  cpu: number;
  memory: number;
  lastSeen: string;

  // Provisioning / connection
  provisioningStatus: "Provisioned" | "Pending" | "Not Started";
  health: "ok" | "checking" | "error";
  connectionMode: "Hybrid+" | "Standard" | "Alternative";
  remoteAccessEnabled: boolean;
  winboxAddress: string;
  /** lan: admin port only. direct: public WinBox port. relay: WireGuard, then WinBox. */
  winboxReach?: "lan" | "direct" | "relay";
  /** Cloud API holds Back-To-Home WireGuard; WinBox uses a public host:port (no client WG). */
  winboxRelay?: boolean;
  wireguardConfig?: string | null;
  bypassModeEnabled: boolean;
  isDefault: boolean;

  // API / legacy credentials
  port: number;
  apiUsername: string;
  apiPassword: string;
  legacyUsername: string;
  legacyPassword: string;
  wireguardTunnelIp: string | null;

  // Status / diagnostics
  description: string;
  lastConnectedAt: string | null;
  lastError: string | null;
  /** Address the router reported on its internet port. */
  wanAddress?: string | null;

  // Set by Disconnect / Reconnect: internet cut for the whole router (ISO times)
  disconnected?: boolean;
  disconnectedAt?: string;
  reconnectedAt?: string;

  // RADIUS
  radiusAddress: string | null;
  radiusSecret: string;
  radiusAccountingPort: number;
  radiusAuthPort: number;

  // Device info
  routerOSVersion: string;
  hardwareModel: string;
  /** The owner's own photo of this router (a small JPEG data URL). Without it a drawing of the model is shown. */
  photoDataUrl?: string | null;
  /** MikroTik routerboard serial — blocks adding the same board as a second router until deleted. */
  hardwareSerial?: string;
  /** Wi-Fi switched on/off from the site (missing = on), and its optional password (admin-only). */
  wifiEnabled?: boolean;
  wifiPassword?: string;
  /** Factory details from the sticker on the router (typed in by the owner; hidden from agents). */
  labelAdminPassword?: string;
  labelWifiName?: string;
  labelWifiPassword?: string;
  /** Fallback board id when serial is missing (CHR / license software-id). */
  softwareId?: string;
  architecture: string;
  cpuCount: string;
  uptime30Day: number | null;
  uptime7Day: number | null;
  /** Hour keys the router checked in, used for the uptime line. */
  seenHours?: string[];

  // Notification overrides (empty = use account-level)
  notificationPhones: string[];
  notificationEmails: string[];

  // Multi-WAN
  multiWanMode: "Single WAN" | "Load Balancing" | "Failover" | "Load Balancing + Failover";
  ispLinks: RouterISPLink[];
  /** Each internet line as the router last tested it (about every 30 seconds, sent when it changes). */
  lineStates?: { port: string; state: "up" | "cable" | "address" | "dead"; since: string }[];
  lineStatesAt?: string | null;

  // Hotspot service setup (captured at onboarding)
  hotspotEnabled: boolean;
  hotspotNetwork: string;
  hotspotGatewayIp: string;
  hotspotDnsServers: string;
  hotspotLoginUrl: string;

  /** Free WiFi: everyone on the hotspot (all APs/ports on the guest bridge) gets internet without a voucher. */
  freeWifiEnabled?: boolean;
  /** When set, free WiFi turns off automatically at this time (epoch ms). */
  freeWifiUntilMs?: number | null;

  // PPPoE service, configurable alongside Hotspot on the same router
  pppoeEnabled: boolean;
  pppoeNetwork: string;

  // Onboarding path — affects how much the provisioning step touches
  routerType: "New Router" | "Existing Router";

  // Only one is active. Cloud checks every login here. Local keeps the vouchers on the MikroTik.
  loginMode?: "cloud" | "local";

  // Wireless capability (SSID also stored here so setup/check-in keep the given name)
  hasWireless: boolean;
  /** Wi‑Fi name chosen at Add Router (or later). Empty → use captive portal / router name. */
  wifiSsid?: string;

  // The port the internet (ISP) cable goes into; ether1 unless the owner chose another.
  wanInterface?: string;
  // The port the owner's computer is plugged into (kept out of the hotspot).
  managementPort?: string;
  /** The setup script keeps the highest numbered ethernet port out of the hotspot. */
  lastPortFree?: boolean;
  // WinBox allowed from the private network on the ISP port.
  adminFromWan?: boolean;
  /** Set when remote WinBox was switched off. Otherwise the router opens it on the next check-in. */
  remoteAccessHold?: boolean;
  /** When Multi-WAN last applied successfully on the live router. */
  multiWanAppliedAt?: string | null;

  /** Cudy (or other) access points on the hotspot ports, kept online without a login (by MAC). */
  cudyAps?: { enabled?: boolean; macs?: string[] };
  /** Daily backup on the router (missing = on) and its time (HH:MM, business time zone). */
  autoBackup?: boolean;
  backupTime?: string;
  /** The router's own logins (WinBox / WebFig) as it reports them at check-in: names and groups only. */
  routerUsers?: { name: string; group: string }[];
  /** Devices the router hears on its own network (access points etc.), from each check-in. */
  /** Added access points the router pinged at its last check-in, by IP (see backend apWatch). */
  apStatus?: Record<string, { online: boolean; checkedAt: string; lastSeenAt?: string }>;
  neighbors?: { mac: string; address: string; identity: string; board: string; platform: string; iface: string; firstSeenAt: string; lastSeenAt: string; online: boolean }[];
  /** When the admin password was set from HotspotPro; or the owner said it is already set. */
  adminPasswordSetAt?: string;
  adminPasswordDismissed?: boolean;
  /** The router's real ports (ethernet, SFP, Wi-Fi) as it reports them at check-in. */
  ports?: string[];
  /** Pause internet (Pause Internet page): the LAN bridge and single ports / Wi-Fi radios. */
  pauseLan?: boolean;
  pausedPorts?: string[];
  /** Ports taken off the hotspot for a while: free internet with no login (e.g. to set up an AP in its cloud). */
  openPorts?: { port: string; untilMs?: number | null; schedule?: { from: string; to: string } | null }[];
  /** The network this router was first set up with, kept so "Reset to default configuration" can return to it. */
  defaultSetup?: { hotspotNetwork?: string; hotspotGatewayIp?: string; wanInterface?: string };

  // Which business location this router belongs to — captive portal and
  // hotspot config are shared across every router in the same location.
  siteId: string | null;

  // Captive portal DNS name captured at onboarding
  dnsName?: string;

  // Admin-initiated pause — traffic through this router is suspended
  // without fully disconnecting it, same idea as pausing a single
  // customer's session but for the whole router.
  paused: boolean;

  // What has been done to this router from the dashboard — shown on its
  // System Information tab.
  snmpConfigured?: boolean;
  walledGardenConfigured?: boolean;
  servicesHardened?: boolean;
  hotspotFilesSyncedAt?: string | null;
  timeSyncedAt?: string | null;
  scriptUpdatedAt?: string | null;
  provisionedAt?: string | null;
  /** Set by Unarchive: the router counts as in use from this moment (archive restarts the 30-day clock). */
  unarchivedAt?: string | null;
  // Secret in this router's setup link (/api/provision/<token>); the server
  // uses it to find the router when it downloads its script.
  provisioningToken?: string;
  activity?: Array<{ at: string; text: string }>;
};

/* -------------------------------------------------------------------------- */
/*                                    DATA                                    */
/* -------------------------------------------------------------------------- */

/** What the owner of a business that was set up for them sees instead of Configuration. */
export const clientNetworkGroup: NavigationGroup = {
  title: "My Network",
  items: [
    { label: "Routers & Passwords", icon: Router, href: "/dashboards/my-network" },
    { label: "Network Map", icon: Network, href: "/dashboards/configuration/network-map" },
    { label: "Pause Internet", icon: Activity, href: "/dashboards/configuration/pause-internet" },
  ],
};

export const navigationGroups: NavigationGroup[] = [
  {
    title: "Main",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, href: "/dashboards" },
      { label: "Vouchers", icon: Gift, href: "/dashboards/vouchers" },
      { label: "Packages", icon: Package, href: "/dashboards/packages" },
      { label: "Active Users", icon: Activity, href: "/dashboards/users" },
      // Agents, with everything about agents (overview, revenue, SMS & email,
      // applications…) inside its page as tabs.
      { label: "Agents", icon: Users, href: "/dashboards/agents" },
      // Invoices for their own customers: mostly installers (a New feature until released).
      { label: "Invoices", icon: ReceiptText, href: "/dashboards/invoices" },
      // Greetings and offers by SMS (hidden when the super admin switched it off).
      { label: "Wish Customers", icon: PartyPopper, href: "/dashboards/greetings" },
    ],
  },
  {
    title: "Configuration",
    // Draws the separator line under this group (it sits right under Agents).
    dividerAfter: true,
    items: [
      {
        label: "PPPoE",
        icon: RadioTower,
        href: "/dashboards/pppoe",
      },
      {
        label: "Routers",
        icon: Router,
        href: "/dashboards/configuration/routers",
      },
      // Pause Internet lives on each router's own page (Pause Internet tab), so it only touches that router.
      {
        label: "Access Points",
        icon: Wifi,
        href: "/dashboards/configuration/access-points",
      },
      {
        label: "Network Map",
        icon: Network,
        href: "/dashboards/configuration/network-map",
      },
      {
        label: "IP Binding",
        icon: Link2,
        href: "/dashboards/configuration/ip-binding",
      },
      {
        label: "Virtual Gateway",
        icon: Cloud,
        href: "/dashboards/configuration/virtual-gateway",
      },
      {
        label: "Sites",
        icon: Building2,
        href: "/dashboards/configuration/sites",
      },
    ],
  },
  {
    title: "Revenue",
    items: [
      {
        label: "Revenue Overview",
        icon: Banknote,
        href: "/dashboards/revenue",
      },
      {
        label: "Router & Agent Revenue",
        icon: Router,
        href: "/dashboards/revenue/router-agent-breakdown",
      },
      // Subscription, payment history and plans together (tabs on the page).
      {
        label: "Payment",
        icon: CreditCard,
        href: "/dashboards/payments",
      },
      // Pay the business's Starlink through HotspotPro (a New feature until released).
      {
        label: "ISP Subscription",
        icon: Satellite,
        href: "/dashboards/isp-subscription",
      },
      {
        label: "Transactions",
        icon: ReceiptText,
        href: "/dashboards/transactions",
      },
      {
        label: "Reports",
        icon: FileBarChart,
        href: "/dashboards/revenue/reports",
      },
      {
        label: "Referrals",
        icon: Gift,
        href: "/dashboards/referrals",
      },
    ],
  },
  {
    title: "Analysis",
    items: [
      {
        label: "Analytics Overview",
        icon: BarChart3,
        href: "/dashboards/analytics",
      },
      {
        label: "Data Usage",
        icon: BarChart3,
        href: "/dashboards/analytics/data-usage",
      },
    ],
  },
  {
    title: "Marketing",
    items: [
      { label: "Point of Sale", icon: Store, href: "/dashboards/point-of-sale" },
      { label: "Orders", icon: ShoppingCart, href: "/dashboards/orders" },
      {
        label: "Transactions",
        icon: ReceiptText,
        href: "/dashboards/marketing-transactions",
      },
      { label: "Top Sellers", icon: Users, href: "/dashboards/top-sellers" },
      { label: "Reports", icon: BarChart3, href: "/dashboards/reports" },
    ],
  },
  {
    title: "Client Sites",
    items: [
      {
        label: "My Client Sites",
        icon: Building2,
        href: "/dashboards/client-sites",
      },
    ],
  },
  {
    title: "Settings",
    items: [
      {
        label: "System Settings",
        icon: Settings,
        href: "/dashboards/settings",
      },
      {
        label: "System Users",
        icon: UserCog,
        href: "/dashboards/settings/users",
      },
      {
        label: "Roles",
        icon: ShieldCheck,
        href: "/dashboards/settings/roles",
      },
      {
        label: "Activity Logs",
        icon: FileText,
        href: "/dashboards/settings/activity-logs",
      },
      {
        label: "Trash",
        icon: Trash2,
        href: "/dashboards/trash",
      },
      {
        label: "Documentation",
        icon: FileText,
        href: "/dashboards/documentation",
      },
    ],
  },
];

/** Sections of new features (see shared/features.ts), listed on Platform Admin → New features. */
export const FEATURE_SECTION_GROUPS = navigationGroups.filter((group) => ["Analysis", "Marketing", "Client Sites"].includes(group.title));

export const quickActions: QuickAction[] = [
  {
    title: "Generate Voucher",
    subtitle: "Create a new voucher",
    icon: Gift,
    iconClass: "bg-soft text-ink ",
    href: "/dashboards/vouchers",
  },
  {
    title: "Packages",
    subtitle: "Manage internet packages",
    icon: Package,
    iconClass: "bg-tint text-ink ",
    href: "/dashboards/packages",
  },
  {
    title: "Add Router",
    subtitle: "Register a new router",
    icon: Router,
    iconClass: "bg-soft text-ink ",
    href: "/dashboards/configuration/routers",
  },
  {
    title: "Add Agent",
    subtitle: "Register a new agent",
    icon: UserPlus,
    iconClass: "bg-tint text-ink ",
    href: "/dashboards/agents?add=1",
  },
  {
    title: "Report",
    subtitle: "See your sales report",
    icon: FileBarChart,
    iconClass: "bg-soft text-ink ",
    href: "/dashboards/revenue/reports",
  },
];

export const statistics: StatisticCard[] = [
  {
    title: "Today's Revenue",
    value: "",
    detail: "See full trend in Analysis",
    icon: Banknote,
    iconClass: "bg-tint text-ink ",
    href: "/dashboards/revenue",
  },
  {
    title: "Active Users",
    value: "",
    detail: "",
    icon: Gift,
    iconClass: "bg-tint text-ink ",
    href: "/dashboards/users",
  },
  {
    title: "Total Vouchers",
    value: "0",
    detail: "View all vouchers",
    icon: Gift,
    iconClass: "bg-soft text-ink ",
    href: "/dashboards/vouchers",
  },
  {
    title: "Data Usage",
    value: "",
    detail: "View usage breakdown",
    icon: Gift,
    iconClass: "bg-soft text-ink ",
    href: "/dashboards/users",
  },
  {
    title: "Routers Online",
    value: "",
    detail: "",
    icon: Router,
    iconClass: "bg-tint text-ink ",
    isNeutral: true,
  },
];


// Filled from the routers as customers sign in. (No sample customers: they showed as made-up people online.)
export const initialActiveUsers: ActiveUser[] = [];


// Filled as the business adds its routers. (No sample routers.)
export const routers: RouterInfo[] = [];
