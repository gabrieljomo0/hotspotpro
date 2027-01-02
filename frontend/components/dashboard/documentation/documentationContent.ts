import type { FeatureKey } from "@/components/dashboard/shared/features";

export type DocSection = {
  id: string;
  title: string;
  summary: string;
  points: string[];
  /** Shown only to businesses that have this feature (Super admin → New features). */
  feature?: FeatureKey;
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
          "HotspotPro runs your MikroTik routers and sells internet through vouchers, online payments and PPPoE. Agents sell for you from their own portal, and customers buy and connect on the WiFi login page.",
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
          "Forgot password on the sign-in page sends a link to set a new one, for owners, agents and system users. If the link cannot be sent to an agent, your bell tells you to give them a new password. Install app is in the menu under your name.",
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
        summary:
          "The first page after you sign in: who is online, how your routers are doing, and revenue for the period you pick.",
        points: [
          "Period: Day, Week, Month, Year, Custom or All time, with arrows to move back and forward.",
          "See it as a List or as Cards. This device remembers your choice, and whether the revenue chart is a line or bars.",
          "Active Users has search, filters and actions right on the dashboard. View all opens the full list there, Show less closes it.",
          "A notice tells you when vouchers were not used for 3 months. Press Keep to keep them; if you do nothing they are deleted on the date shown and wait in the Trash for 7 days.",
          "The search box on top finds routers, customers and vouchers (Ctrl + K).",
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
        summary:
          "Everyone using your WiFi, in tabs: Active, In use, Inactive, Expired, Blocked, Loyalty and Traffic.",
        points: [
          "Green means online and red means off, everywhere in the dashboard.",
          "Search, and filter by status, router or package.",
          "Actions for a customer: Extend voucher, top up data, change package, pause, disconnect, block, or delete. Extra time or data reaches the phone by itself.",
          "A voucher that ran out has Renew.",
          "A voucher's page shows what was used, lost and left, the devices, the sites visited, and how strong the Wi-Fi signal was, where the router reports it.",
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
          "A printed voucher carries the address that opens your login page. What an agent prints in their own portal also carries the agent's name, small under the router's name.",
          "An A4 sheet holds as many vouchers as can still be read. For bigger ones, pick \"A4, bigger vouchers\", or your own number of columns and rows.",
          "The name on them can be the router's, the site's, the business's, or a custom name you type. Set the usual one under Settings → General.",
          "The QR code design has the code and a QR code. On your Wi-Fi, the customer points the phone's camera at it and is signed in without typing.",
          "Every voucher on a printed sheet carries its number (#1, #2, #3 …) so a sheet can be counted and handed out in order, including reprints of an agent's unsold vouchers.",
          "Move vouchers to another batch, or filter by package, status, date, or online/giveaway.",
        ],
      },
      {
        id: "voucher-actions",
        title: "Actions on a voucher or a batch",
        summary:
          "Open a batch, or press the three dots of a voucher, to act on it.",
        points: [
          "Not used yet: copy the login, send it by SMS or WhatsApp, mark it as sold, print it, give it to an agent, block or unblock it.",
          "In use: Extend voucher (days, hours and minutes), add data, change package, pause, block. When it ran out: Renew.",
          "Tick several vouchers in a batch to do one thing to all of them. Used vouchers are left alone where an action is only for unused ones.",
          "Every extension, top-up, renewal and change of package is written on the voucher with its date and who did it.",
          "Red actions block or delete, and ask first. Deleted vouchers, batches, packages and routers wait in the Trash for 7 days and can be restored.",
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
          "Each package has its own name, and a price above 0 unless it is a free trial. A router can have one free trial.",
          "Active sells everywhere you allow. Hidden is not sold on the login page, but its vouchers still work. Disabled also stops its vouchers until you switch it on again.",
          "On the login page a featured package comes first with a Popular mark, then the lower order number, then the cheapest.",
          "When you rename a package, its vouchers go on working.",
          "Packages an agent made are marked so you can check the price. Deleted packages can be brought back from Recently deleted.",
        ],
      },
      {
        id: "slow-down",
        title: "Slow down after the data",
        feature: "slow-down",
        summary: "For Time + data packages: Time & data → When data is used up → Slow down, then the speed.",
        points: [
          "When the data is used up the internet goes on at the slow speed until the time ends. Set to Stop, it ends there, as before.",
          "On a MikroTik the phone may lose the internet for a moment and comes back by itself. On a Virtual Gateway the customer types the voucher again.",
          "Adding data to the voucher makes it fast again.",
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
        summary:
          "Configuration → Routers → Add router. Pick the make first; a MikroTik gets a command to paste into it.",
        points: [
          "Give it a name and a site, and choose New router (a full, fresh setup) or Existing router (keeps what is on it; its hotspots open your HotspotPro login page).",
          "Check the internet port (normally ether1), then paste the command into the router's terminal. The page finishes by itself when the router answers.",
          "Ruijie (Reyee) gateways, routers and access points have their own steps: you type the settings shown into Ruijie Cloud or the device.",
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
          "Overview: Overview (live status, WinBox access, device details, charts), Network Map, Internet Users, Signal, Access Points, Agents and Logs.",
          "Hotspot: Hotspot (WiFi name and password, speed, time-outs), Captive Portal (design with a live preview), Site blocking and Pause Internet.",
          "Usage: Data Usage and Reports.",
          "Setup: Multi-WAN and Advanced.",
          "More Actions: Reboot, Reprovision, Sync hotspot files, Sync router time, Configure SNMP, Configure walled garden, Harden services, Notification contacts, Refresh WinBox, Regenerate API credentials, Download provision script, Edit details and more. Each asks first and shows whether it worked.",
        ],
      },
      {
        id: "multi-wan",
        title: "Two or more internet lines",
        summary:
          "Multi-WAN on a router's page uses more than one internet line: load balancing (customers shared between the lines), failover (a second line takes over), or both.",
        points: [
          "Each line shows if it is working or down and since when. The router tests every line by itself about every 30 seconds.",
          "The Network Map shows every line and which ones are carrying customers.",
        ],
      },
      {
        id: "signal",
        title: "Wi-Fi signal and distance",
        summary:
          "The Signal tab shows how many customers are near or far and how strong their signal is, the weakest first.",
        points: [
          "The distance is worked out from the signal, so take it as a guide: walls make a phone look farther away.",
          "Set there how far your access points reach (up to 1,000 m), so the distances and the maps fit your place.",
          "Access points of other makes do not always report the signal. Then you still see which access point a phone was on, but not the distance.",
        ],
      },
      {
        id: "site-blocking",
        title: "Site blocking",
        summary:
          "Each MikroTik has a Site blocking tab: one switch against torrents, pirated downloads and adult sites, and your own list of blocked sites.",
        points: [
          "Changing one router leaves the others as they are. Settings → Site blocking lists every router with what it blocks.",
        ],
      },
      {
        id: "ip-binding",
        title: "Devices that need no login",
        feature: "ip-binding",
        summary:
          "Configuration → IP Binding lets a device such as a printer, a TV or the office computer go online without a voucher, or blocks one.",
        points: [
          "Pick the device from those on the network, or type its MAC or IP address, and set an end date if you want.",
          "Auto binding: tick several devices at once, also ones that are not connected now. Each is bound by itself when it joins again.",
        ],
      },
    ],
  },
  {
    id: "access-points",
    title: "Access Points & Gateways",
    sections: [
      {
        id: "which-one",
        title: "What holds customers back until they pay",
        summary:
          "Every place needs one device that stops people until they sign in and opens your login page. That device is the gateway. An access point only spreads the Wi-Fi.",
        points: [
          "With a MikroTik at the place, the MikroTik is the gateway. Any make of access point works behind it, even one with no login page of its own.",
          "Typing an access point's MAC address in HotspotPro tells you which device it is. It does not stop people by itself.",
        ],
      },
      {
        id: "access-points-add",
        title: "Access points behind a MikroTik",
        summary:
          "Set the access point to Access Point mode, not Router mode, make its Wi-Fi open (no password), and plug it into the MikroTik. Customers get your login page from the MikroTik.",
        points: [
          "Leave the access point's own login page (captive portal) off.",
          "In Router mode everyone on it counts as one device, so customers cannot be told apart.",
          "Add it under Configuration → Access Points with its name, MAC address and IP address, and link it to its router. You then see when it is on or off and who is on it.",
          "The maker's cloud (Cudy, Ruijie, Omada and others) is not needed for customers to sign in. You may still want it to change the access point's own settings.",
        ],
      },
      {
        id: "access-points-found",
        title: "Access points found by themselves",
        feature: "found-aps",
        summary:
          "An access point plugged into a MikroTik shows on the map and on Access Points without typing anything in.",
        points: [
          "Many makes are recognised by their MAC address, such as Cudy, TP-Link, Ubiquiti, Ruijie and Tenda.",
          "Open one to name it, add your own photo, read its setup tips, or let it skip the login page so its maker's app works.",
        ],
      },
      {
        id: "virtual-gateway",
        title: "A place with no MikroTik: Virtual Gateway",
        feature: "virtual-gateway",
        summary:
          "Configuration → Virtual Gateway. The access point or router runs the login itself: it stops people, opens your login page and asks HotspotPro about every voucher.",
        points: [
          "It works only on a device with a Captive Portal page that takes an outside login page and RADIUS. Without one, use a MikroTik in front.",
          "Add the gateway, plug in the device (make, name and MAC address), then type the settings shown into the device. Until you do, there is no login page and people go online for free.",
          "If the place has a MikroTik you do not need this.",
          "A blocked or paused customer may stay online on such a device until their session ends, because it cannot be told to cut them off at once.",
        ],
      },
      {
        id: "virtual-gateway-cudy",
        title: "Cudy on a Virtual Gateway",
        feature: "virtual-gateway",
        summary:
          "No Cudy app or Cudy account is needed. You type the settings on the Cudy's own web page.",
        points: [
          "Models that show a Captive Portal page include WR1300, WR1500, WR3000, WR3600, AP1200 and AP3600. AP1300, AP3000 and the outdoor models did not show one: put those behind a MikroTik. Type the model when you plug it in and HotspotPro tells you.",
          "Update it first, plug the internet cable into its WAN port and set it to Wireless Router mode. The login page does not work in Access Point mode.",
          "Each Cudy has its own RADIUS NAS ID. Use the one shown for that device, so its light and its customers are right.",
          "The login covers that Cudy's own Wi-Fi only. People on another access point plugged in behind it go online without paying.",
          "Test it with a phone: the login page should open, and after a voucher the phone should show under that device.",
        ],
      },
      {
        id: "network-map",
        title: "Network Map",
        feature: "network-map",
        summary:
          "Configuration → Network Map, or the Network Map tab of a router: every port, internet line and access point, with the clients on each.",
        points: [
          "Four forms: Pictures (a photo of every device under its port, the easiest on a phone), Ports, Tree (from the internet down) and Circle (the router in the middle).",
          "Green works, red is off. Dots run along a line while data runs through it.",
          "Tap anything to open its details right beside it on the map (under it on a phone). Close it with the X, or tap an empty part of the map.",
          "Every client shows Paid, Free, No internet or Blocked. Free is a giveaway, a reward or a free trial, or a device you let through without logging in. No internet means they have not signed in yet.",
          "Drag the map to move it, zoom, or open it full screen. The search box finds one voucher, phone or device.",
        ],
      },
      {
        id: "open-device-page",
        title: "Open a device's own settings from anywhere",
        feature: "device-page",
        summary:
          "On the Network Map, tap an access point, switch or gateway behind a MikroTik and press Open device page.",
        points: [
          "It works for any make, without its maker's cloud. The router must be online with remote access on.",
          "The device still asks for its own password. The page closes by itself after half an hour without use.",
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
          "Buy Online Vouchers and Apply to be an Agent are independent, hideable permissions — turn either off and it disappears from the portal.",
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
          "A site made by mistake can be deleted from the list or its own page. Its routers stay and keep working.",
          "A system user who is not an Administrator only works on the sites and routers you give them.",
        ],
      },
    ],
  },
  {
    id: "agents",
    title: "Agents",
    sections: [
      {
        id: "agent-management",
        title: "Managing agents",
        summary: "Agents sell your vouchers. The Agents page has three tabs: All Agents, Agent Applications and Messages (chat with your agents).",
        points: [
          "All Agents shows today's revenue, what is owed to you, wallet balances and commission, then a list: name, phone, router, an Access switch, sold, remaining, revenue and owed. View opens an agent's own page.",
          "The revenue filter takes a day, week, month, date range or time of day; Remaining and Owed always show the current position.",
          "Add agent asks for name, email, username, phone and more. They are active straight away, with a temporary password shown once for you to give them.",
          "The Access switch turns an agent's sign-in on or off.",
          "An agent's page has tabs: Overview (sales, wallet, commission, payments), Application details, Activity, Access, Settings and Permissions. Its menu has Copy login link, Reset password, Reset PIN and Sign out everywhere. Access is who can sign in and for how long, Permissions is everything they may do, Settings is reselling, messages and alerts.",
          "Wallet funding can be required before an agent makes vouchers; the number they can make is then capped by wallet balance ÷ package price.",
          "Applications sent from the WiFi login page (\"Apply to be an Agent\") land in Agent Applications with everything the applicant entered, including ID and selfie, and a checklist before you approve or reject.",
          "Emails to applicants: each email is written for you there and Open in Gmail sends it.",
        ],
      },
      {
        id: "agent-permissions",
        title: "Agent permissions",
        summary: "On an agent's Permissions tab pick Ready to work, Vouchers only or Viewer only, choose how they get vouchers, then fine-tune what they may do.",
        points: [
          "Groups: Dashboard, Users / Connections, Sales, Vouchers, Wallet, Packages, Transactions, Reports, SMS, Support Tickets and Their profile.",
          "Each permission is on or off. Change one and the kind of agent says Custom.",
          "How they get vouchers: they make their own, they pay first from their wallet, or they only get the ones you send.",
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
        summary: "Customers pay for packages online through your own Hubtel or Paystack account. Everything about it is set up in one place: Settings → Payments.",
        points: [
          "Payment gateway: your Hubtel keys (Ghana) or your Paystack keys (Ghana, Kenya, Côte d'Ivoire, Nigeria, South Africa), so customers can pay on the WiFi login page. What they can pay with follows your country in Settings → General.",
          "With Paystack: paste the keys, copy the Webhook URL shown into Paystack, then press Check keys and Save.",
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
        summary:
          "The Revenue menu has Revenue Overview, Router & Agent Revenue, Payment, Transactions, Reports and Referrals. Each router also has Data Usage and Reports tabs.",
        points: [
          "A sale is a voucher somebody has used. Giveaway and free trial vouchers are never counted as sales.",
          "Gave a voucher to someone for free? Open its three dots and press Given for free, not sold. It leaves your revenue and the seller's sales, and its internet keeps working. Not free, count it again undoes it. One paid online stays counted.",
          "Packages, in Revenue Overview (and in Reports), shows how well each package does: its share of the sales, growth, how many of the vouchers made have sold, and how much of their data customers really use.",
          "Vouchers bought, in Revenue Overview, lists every voucher bought in the days you pick, with the money of each day.",
        ],
      },
    ],
  },
  {
    id: "wishes",
    title: "Wish Customers",
    sections: [
      {
        id: "wishes-overview",
        title: "Greetings and offers",
        summary:
          "Wish Customers texts a greeting, an offer or your own words to the customers you choose, and can show a wish on your login page.",
        points: [
          "Each SMS is paid from your own SMS account. A wish on the login page costs no SMS.",
          "Switch a holiday on and your customers are texted that day, once, after 8:00 in the morning. All days are off until you switch them on.",
          "Send offers only to people who agreed to get them.",
        ],
      },
    ],
  },
  {
    id: "invoices",
    title: "Invoices & Adverts",
    sections: [
      {
        id: "own-invoices",
        title: "Invoices for your own customers",
        summary: "Main → Invoices: your own business name, logo and phone numbers on an invoice for your customer.",
        feature: "invoices",
        points: [
          "Fill in your details once. They go on every invoice; Edit details changes them.",
          "Pick from Shop adds items with a click. You can change every price, and type items of your own, such as labour.",
          "PDF downloads the invoice. Send shares the PDF from a phone, or writes the invoice on WhatsApp from a computer.",
        ],
      },
      {
        id: "portal-adverts",
        title: "Adverts on your captive portal",
        summary: "Settings → Adverts: up to five adverts above the login, on all your routers or the ones you pick.",
        feature: "portal-ads",
        points: [
          "An advert has words, a picture or both, and can have a last day. More than one take turns.",
          "HotspotPro's adverts show on your captive portal only if you switch them on there. They are off until you do.",
        ],
      },
      {
        id: "client-sites-parts",
        title: "Installer: what the client can use",
        summary: "Installer → My Client Sites → What they can use: give the client the full business, or a simple one like an agent's.",
        feature: "client-sites",
        points: [
          "Configuration always stays with you: the client cannot add or set up a router. They can look at the network map.",
          "Their payments, subscription and support access always stay with them.",
        ],
      },
      {
        id: "client-sites-access",
        title: "Installer: getting access, and access after handing over",
        summary: "Installer → My Client Sites → New client site. The first time it asks for installer access; you get a text when it is approved.",
        feature: "client-sites",
        points: [
          "Handing a business over is for good: it becomes the client's and you can no longer open it.",
          "To work on it again, press Ask for access. The client gets a 6-digit code by text and at the top of their dashboard. Type the code they give you, or wait until they press Confirm.",
          "It then stays open for 24 hours, or until the client turns it off in Settings → Support access.",
          "After handing over, open Sign-in details to copy the link, username and default password, or to make a new one. They work until the client changes the password.",
          "Until then the client's vouchers, agents and payment settings stay closed. The first time, the client also types a code sent to their phone. After the password is changed you can only ask for access. Only the client sets the Mobile Money or bank details that receive the money; an installer never can.",
          "Every client stays in My clients, locked until they let you in. Either of you can end it: Stop working with them, or the client in Settings → Support access. Only HotspotPro can connect you again.",
        ],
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
        summary: "Settings has one row of tabs: General, Payments, Messages & alerts, Security, Site blocking and Sites. System users, Roles and Activity logs are separate pages in the Settings menu.",
        points: [
          "General: your business name and contact numbers, country, region and currency, how new voucher codes look, loyalty and voucher cleanup.",
          "Payments: the Hubtel or Paystack gateway, who gets paid, agent payouts.",
          "Messages & alerts: the SMS gateway, texts when a router goes off (to you and, if you choose, that router's agents), alerts in the bell, the name customers see on texts, your agents' WhatsApp group, and the log of every text sent.",
          "Security: what protects the account, and recent sign-ins with their internet address.",
          "Sites: your business web address.",
          "Portal design, templates and network settings live on each router's own page, not in Settings.",
          "Currency: amounts show in the currency you choose. Switching currency only changes the label — amounts are not converted — so re-price your packages if you change it.",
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
          "When a router goes off: if a router stops checking in for 5 minutes, a text (and email) goes to the phones you set, once, and another when it comes back. Switch on \"Also text the agents on that router\" to tell them too. With no phone set, the owner's own phone gets it.",
          "Texts to online buyers: write the text people get with their voucher code and choose the name it comes from. A new name is a request: HotspotPro registers it and texts you when it is ready.",
          "Texts to you: an access point goes off, a router is connected, a package is created, vouchers are finishing, someone wants to be an agent, a customer sends feedback, old vouchers will be deleted, the subscription is ending, the password is changed. All are on; switch off the ones you do not want. They go out through your own SMS gateway, or HotspotPro sends them for you when you have none.",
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
          "They can buy a package online, log in with a voucher, start a free trial if you allow it, or apply to be an agent.",
          "It uses the design and settings of that router's site.",
        ],
      },
      {
        id: "running-out",
        title: "When time or data is about to finish",
        feature: "running-out",
        summary:
          "The customer sees it on their phone, with Top up and Buy more. Top up adds to the voucher they are using.",
        points: [
          "You set when to tell them, and whether to text them too, under Settings → General → Running out.",
          "Customers who buy online can choose auto renew: the payment request comes by itself and the same voucher carries on after they approve it.",
        ],
      },
      {
        id: "new-phone",
        title: "The same voucher on another phone",
        feature: "voucher-move",
        summary:
          "A customer can carry on with their voucher on a new phone; the old one is signed out.",
        points: [
          "They log out on the first phone, or give the move code or their phone number. You can also allow it yourself when a phone is lost.",
        ],
      },
    ],
  },
];
