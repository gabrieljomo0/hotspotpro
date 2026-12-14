export type DocSection = {
  id: string;
  title: string;
  summary: string;
  points: string[];
};

export type DocCategory = {
  id: string;
  title: string;
  sections: DocSection[];
};

export const DOCUMENTATION: DocCategory[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    sections: [
      {
        id: "overview",
        title: "What HotspotPro is",
        summary:
          "HotspotPro runs your MikroTik routers and sells internet through vouchers, online Mobile Money payments and PPPoE. Agents sell for you from their own portal, and customers buy and connect on the WiFi login page.",
        points: [
          "One account can run many sites, each with its own routers.",
          "People who use it: you (the owner), your system users (with a role), your agents, and your customers.",
          "Customers never see the dashboard, only the WiFi login page on their phone.",
        ],
      },
      {
        id: "login",
        title: "Logging in",
        summary: "You and your system users sign in at /login. Agents sign in on the agent sign-in page, or with the login link you copy from their page.",
        points: [
          "Forgot password on the sign-in page sends a link to set a new one.",
          "Customers' WiFi login page is /portal.",
        ],
      },
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard Overview",
    sections: [
      {
        id: "main-dashboard",
        title: "The main dashboard",
        summary: "The first page after you sign in: revenue for the period you pick, who is online, and how your routers are doing.",
        points: [
          "Period: Day, Week, Month, Year, Custom or All time, with arrows to move back and forward.",
          "Quick actions: Generate Voucher, Packages, Add Router, Add Reseller.",
          "Cards for revenue, active users, recent activity and network status (which routers are on or off).",
          "A banner to join the business owners' WhatsApp group.",
        ],
      },
    ],
  },
  {
    id: "users",
    title: "Active Users & Sessions",
    sections: [
      {
        id: "users-list",
        title: "Managing connected customers",
        summary: "Everyone using your WiFi, in tabs: Active, Inactive, Expired, Blocked and Loyalty, each with a count.",
        points: [
          "Search, and filter by status, router or package.",
          "Actions per customer: extend time, top up data, pause, disconnect, block, change package, or delete.",
          "Session details opens one page with the session, live usage and connection details.",
          "PPPoE customers are under Configuration → PPPoE.",
        ],
      },
    ],
  },
  {
    id: "vouchers",
    title: "Vouchers",
    sections: [
      {
        id: "voucher-generation",
        title: "Generating vouchers",
        summary: "Create batches of prepaid access codes tied to a package, with full control over format and quantity.",
        points: [
          "Choose package, batch reference, code format (uppercase/lowercase/mixed/numeric), code length, quantity, and an optional prefix.",
          "Mark a batch as a giveaway to exclude it from revenue reporting.",
          "If an agent's wallet-funding requirement is on, the quantity they can generate is capped by their wallet balance ÷ package price.",
        ],
      },
      {
        id: "voucher-printing",
        title: "Printing and batches",
        summary: "Every batch can be opened, printed or downloaded as a PDF.",
        points: [
          "Every voucher on a printed sheet carries its number (#1, #2, #3 …) so a sheet can be counted and handed out in order, including reprints of an agent's unsold vouchers.",
          "Move vouchers to another batch, or filter by package, status, date, or online/giveaway.",
        ],
      },
      {
        id: "voucher-cleanup",
        title: "Automatic voucher cleanup",
        summary: "Set once how long used and expired vouchers are kept before they are cleared automatically.",
        points: [
          "One setting for every router, and a different one for a single router if you want.",
          "A router without its own setting follows the main one; \"Use default\" removes a router's own setting.",
          "Saving runs a cleanup straight away, then it keeps running on its own.",
        ],
      },
    ],
  },
  {
    id: "packages",
    title: "Packages",
    sections: [
      {
        id: "package-management",
        title: "Creating and managing packages",
        summary: "A package is what a customer buys: time, data, speed, number of devices and price.",
        points: [
          "The form has four steps: Basics, Where it's sold, Time & data, Speed & devices, plus Advanced features and Visibility.",
          "Quick templates give a ready start (for example Daily, 3 Days, 12 Hours, data bundles, Free Trial).",
          "Where it's sold: on chosen routers or everywhere. Tick \"All agents\" to let every agent sell it, including agents added later.",
          "A package can slow a customer down after a data amount instead of cutting them off.",
          "Packages an agent made are marked so you can check the price. Deleted packages can be brought back from Recently deleted.",
        ],
      },
    ],
  },
  {
    id: "routers",
    title: "Routers",
    sections: [
      {
        id: "adding-routers",
        title: "Adding a router",
        summary: "The Add Router wizard walks through connecting a physical MikroTik device.",
        points: [
          "Step 1: name the router, choose New Router (full provisioning) or Existing Router (connect-only, doesn't touch current config), and assign it to a Business/Site — pick an existing one or create a new one inline.",
          "Step 2: a generated provisioning command is pasted into the router's terminal; the system polls automatically (with a manual \"Check Now\" option) until it connects.",
          "Step 3: configure Hotspot and/or PPPoE service — both can run on the same router — plus WireGuard remote-access details and generated API credentials.",
        ],
      },
      {
        id: "router-list",
        title: "The routers list",
        summary: "A horizontal table of every router: provisioning status, CPU/memory, online status, and remote access, filterable by All/Online/Offline/Pending/Error.",
        points: [
          "Remote Access is a real, working toggle — switching it on assigns a WinBox address automatically.",
          "The Actions dropdown covers View Details, Edit, Reboot, Regenerate WinBox, and Delete, each opening a confirmation dialog before anything happens.",
        ],
      },
      {
        id: "router-detail",
        title: "A router's own page",
        summary: "Clicking a router opens its page, with tabs in four groups.",
        points: [
          "Overview: Overview (live status, WinBox access, device details, charts), Internet Users, Agents and Logs.",
          "Hotspot: Hotspot (WiFi name and password, speed, time-outs), Captive Portal (design with a live preview) and Pause Internet.",
          "Usage: Data Usage and Reports.",
          "Setup: Multi-WAN and Advanced.",
          "More Actions: Reboot, Sync hotspot files, Sync router time, Configure SNMP, Configure walled garden, Harden services, Notification contacts, Refresh WinBox, Regenerate API credentials, Download provision script, Edit details and more. Each asks first and shows whether it worked.",
        ],
      },
    ],
  },
  {
    id: "hotspot-captive-portal",
    title: "Hotspot & Captive Portal",
    sections: [
      {
        id: "shared-by-site",
        title: "Shared setup across a business",
        summary:
          "Hotspot and captive portal settings are stored per business/site, not per router — every router assigned to the same business automatically shares the same network name, portal template, colors, and customer-experience settings.",
        points: [
          "Change it once on any router in that business, and every other router in the same business reflects it immediately.",
          "\"Apply this setup to other sites too\" lets you push one business's setup to selected businesses, or to every business at once.",
          "The SSID itself can be set to \"same for every site\" (one network name everywhere) or \"per-router\" (each keeps its own).",
        ],
      },
      {
        id: "templates",
        title: "Templates and design",
        summary: "14 login page designs, Classic (the default) plus Dark, Ocean Blue, Sunset, Midnight Glass, Aurora, Minimal Mono, Emerald Fresh, Royal Gold, Coral Pop, Kente, Neon Night, Cafe Latte and Skyline.",
        points: [
          "Change colours, logo, font, language and background picture.",
          "Login method: username and password, or PIN only.",
        ],
      },
      {
        id: "customer-experience",
        title: "Customer experience toggles",
        summary: "Fine-grained control over what appears on the login page, all reflected live in the preview panel.",
        points: [
          "Show packages, package device limits, package time, device MAC, allow online purchases, buy-for-another-device, feedback button.",
          "Buy Online Vouchers and Apply for Reseller are independent, hideable permissions — turn either off and it disappears from the portal.",
          "Free trial: enable/disable, button text, trials per device, one-click vs phone-verification mode, button position, and a cooldown option.",
          "Advertisements can be toggled on or off per business.",
        ],
      },
    ],
  },
  {
    id: "businesses",
    title: "Sites",
    sections: [
      {
        id: "business-concept",
        title: "What a site is",
        summary: "A site is a named group of routers at one place or brand. They are listed under Configuration → Sites.",
        points: [
          "Make one while adding a router (pick a site or type a new name), or on the Sites page.",
          "Routers in the same site share their hotspot and login page setup.",
          "A system user who is not an Administrator only works on the sites and routers you give them.",
        ],
      },
    ],
  },
  {
    id: "agents",
    title: "Agents & Resellers",
    sections: [
      {
        id: "agent-management",
        title: "Managing agents",
        summary: "Agents (resellers) sell your vouchers. The Agents page has three tabs: All Agents, Agent Applications and Messages (chat with your agents).",
        points: [
          "All Agents shows today's revenue, what is owed to you, wallet balances and commission, then a list: name, phone, router, an Access switch, sold, remaining, revenue and owed. View opens an agent's own page.",
          "The revenue filter takes a day, week, month, date range or time of day; Remaining and Owed always show the current position.",
          "Add agent asks for name, email, username, phone and more. They are active straight away, with a temporary password shown once for you to give them.",
          "The Access switch turns an agent's sign-in on or off.",
          "An agent's page has tabs: Overview (sales, wallet, commission, payments), Application details, Activity, Access, Settings and Permissions. Its menu has Copy login link, Reset password, Reset PIN, Sign out everywhere and Take access away.",
          "Wallet funding can be required before an agent makes vouchers; the number they can make is then capped by wallet balance ÷ package price.",
          "Applications sent from the WiFi login page (\"Apply as Reseller\") land in Agent Applications with everything the applicant entered, including ID and selfie, and a checklist before you approve or reject.",
          "Emails to applicants: each email is written for you there and Open in Gmail sends it.",
        ],
      },
      {
        id: "agent-permissions",
        title: "Agent permissions",
        summary: "On an agent's Permissions tab pick Viewer only, Voucher creator or Custom, then fine-tune what they may do.",
        points: [
          "Groups: Dashboard, Users / Connections, Sales, Vouchers, Wallet, Packages, Transactions, Reports, SMS, Support Tickets and Settings.",
          "Each permission is Allowed, Denied or Approval Required.",
          "Starting points: Full Agent, Sales Agent, Voucher Agent, Support Agent, Associate Admin and Read Only.",
        ],
      },
      {
        id: "agent-portal",
        title: "The agent's own portal",
        summary: "Each agent signs in to their own portal. It shows only what their permissions allow.",
        points: [
          "Menu: Dashboard, Active Users, Sales & Revenue, Vouchers, Packages, Reports, Messages, SMS, Support Tickets and My Profile.",
          "Dashboard: a sales card (total sales, vouchers sold, commission) with a small period filter, and their wallet and commission.",
          "Vouchers: their batches with View codes and Print, and Vouchers From Admin when you have sent them a batch.",
          "Packages: ones you gave them, or their own made with Quick Create (name, price, time, optional data). They never pick a router; it uses the router you gave them.",
          "Alerts reach them in the bell on their portal, and a Join button opens your agents' WhatsApp group if you set one.",
          "Support Tickets they escalate reach you on the Agents page.",
          "Their password is changed on My Profile; signing out is in the top-bar menu.",
        ],
      },
      {
        id: "messages",
        title: "Messages to agents",
        summary: "Agents hear about stock and new vouchers in the bell of their own portal (Settings → Messages & alerts → Alerts in the bell). Router-off texts can also go to the agents working on that router.",
        points: [
          "Your agents' WhatsApp group link is set under Settings → Messages & alerts; agents see a Join button in their portal.",
        ],
      },
    ],
  },
  {
    id: "payments",
    title: "Payments & Transactions",
    sections: [
      {
        id: "payments-overview",
        title: "Taking payments online",
        summary: "Customers pay for packages with Mobile Money through Hubtel. Everything about it is set up in one place: Settings → Payments.",
        points: [
          "Payment gateway: your Hubtel keys, so customers can pay on the WiFi login page.",
          "Who gets paid: one Hubtel account for everything, or a separate account for each site or router.",
          "Agent payouts: send agents their commission by Mobile Money from your Hubtel account.",
          "Revenue → Payment lists every payment that came in. Online buyers' phone numbers are kept by HotspotPro (super admin), not shown to businesses.",
          "Request a new payment gateway if the one you need isn't listed.",
        ],
      },
    ],
  },
  {
    id: "reports",
    title: "Revenue & Reports",
    sections: [
      {
        id: "analytics-overview",
        title: "What's available",
        summary: "The Revenue menu has Revenue Overview, Router & Agent Revenue, Payment and Transactions. Each router also has Data Usage and Reports tabs.",
        points: [],
      },
    ],
  },
  {
    id: "loyalty",
    title: "Loyalty",
    sections: [
      {
        id: "loyalty-overview",
        title: "Points and redemption",
        summary: "Active Users → Loyalty lists customers' loyalty points; points can be redeemed for them there.",
        points: [],
      },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    sections: [
      {
        id: "settings-structure",
        title: "How Settings is organized",
        summary: "Settings has one row of tabs: General, Payments, Messages & alerts, Security and Sites. System users, Roles and Activity logs are separate pages in the Settings menu.",
        points: [
          "General: your business name and contact numbers, country, region and currency.",
          "Payments: the Hubtel gateway, who gets paid, agent payouts.",
          "Messages & alerts: the SMS gateway, texts when a router goes off (to you and, if you choose, that router's agents), alerts in the bell, the name customers see on texts, your agents' WhatsApp group, and the log of every text sent.",
          "Security: what protects the account, and recent sign-ins with their internet address.",
          "Sites: your business web address.",
          "Portal design, templates and network settings live on each router's own page, not in Settings.",
          "Currency: amounts show in Ghana cedis (GH₵) by default. Switching currency only changes the label — amounts are not converted — so re-price your packages if you change it.",
        ],
      },
      {
        id: "account",
        title: "Your own account",
        summary: "Account (from your name in the top bar) holds your own name and phone, your sign-in email and your password.",
        points: [],
      },
    ],
  },
  {
    id: "roles-permissions",
    title: "System users & roles",
    sections: [
      {
        id: "roles-overview",
        title: "Roles",
        summary: "Settings → Roles has one card per role (Administrator, Manager, Client, Technician, Financial, Customer Support). Switch what each role may do and press Save; the server checks it on every action.",
        points: [
          "Permissions are grouped: Finance & Sales, Customers & Support, Network, Settings & Team.",
          "By default only Administrator and Technician can add or set up routers and run router commands, and only Administrator has the payment gateway.",
          "A Client runs the WiFi business at their sites and sees themselves as \"Admin\", without the router side unless you switch it on.",
          "Back to default puts a role's normal permissions back.",
        ],
      },
      {
        id: "admin-team",
        title: "System users",
        summary: "Settings → System users lists everyone with their own login to this dashboard: their role, the sites and routers they may work on, and whether they can sign in.",
        points: [
          "Add user sets their name, contact, password, role and sites.",
          "Edit changes any of that, or switches their access off.",
          "Apart from Administrator, a user only sees and works on the sites and routers you give them.",
        ],
      },
    ],
  },
  {
    id: "activity-logs",
    title: "Activity Logs",
    sections: [
      {
        id: "activity-overview",
        title: "What gets logged",
        summary: "Settings → Activity logs lists what was done in this dashboard: vouchers generated, packages and routers changed, agents added or switched off, users and settings changed.",
        points: [
          "Filter by type (Voucher, Package, Router, Agent, User, Settings) and by period.",
          "Clear log empties it (you are asked first).",
          "Who signed in, when and from where is under Settings → Security → Recent sign-ins.",
        ],
      },
    ],
  },
  {
    id: "alerts",
    title: "Alerts",
    sections: [
      {
        id: "alerts-overview",
        title: "Alerts in the bell, and router-off texts",
        summary: "Settings → Messages & alerts has both: alerts in the bell for stock and vouchers, and texts when a router goes off.",
        points: [
          "Alerts in the bell: an agent makes vouchers, an agent is running out, a package is running low, a package is sold out. Each can be switched on or off, limited to one site or router, given a number to warn at, and shown to you, the agent, or both.",
          "When a router goes off: if a router stops checking in for 5 minutes, a text (and email) goes to the phones you set, once, and another when it comes back. Switch on \"Also text the agents on that router\" to tell them too. Texts need the SMS gateway switched on.",
        ],
      },
    ],
  },
  {
    id: "captive-portal-customer",
    title: "The Customer-Facing Captive Portal",
    sections: [
      {
        id: "customer-login",
        title: "What customers see",
        summary: "The /portal page customers land on when they join the WiFi. It is separate from every dashboard.",
        points: [
          "They can buy a package with Mobile Money, log in with a voucher, start a free trial if you allow it, or apply to be a reseller.",
          "It uses the design and settings of that router's site.",
        ],
      },
    ],
  },
];
