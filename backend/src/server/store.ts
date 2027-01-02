// The HotspotPro database.
//
// MANY BUSINESSES, ONE SERVER. Every business that signs up gets its own TENANT: a completely
// separate partition holding its routers, vouchers, packages, payments, sessions and settings.
// All the functions below work on "the current tenant", which is set per request (see
// tenancy.ts / the HTTP adapter) with AsyncLocalStorage. Code that runs outside a tenant and
// touches tenant data throws instead of guessing, so one business can never see another's data.
// Platform-level things (accounts, the tenant list, the activity log, webhook events and the
// shared RADIUS secret) live at the top of the file.
//
// Storage: a single JSON file (data/db.json) kept in memory and written back to disk
// atomically (write to a temp file, then rename), so a crash can never leave
// a half-written file. When Supabase is configured, the same document is also
// saved there, so a host with a temporary disk (Render) does not lose it.
//
// It is built for ONE server process (which is how `npm run dev` / `npm
// start` run). When you outgrow that, replace the functions in this file
// with Postgres calls — nothing else in the app talks to the file directly.

import { wake } from "./changeWait";
import { noteSmall, smallChange } from "./smallChange";
import { pastSales, purgedSales, priceMap, stampSales } from "./saleRecords";
import crypto from "node:crypto";
import fs from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { pushDatabase, supabaseEnabled } from "./supabaseRemote";
import { SplitSaver, type SplitRoot } from "./splitStore";
import path from "node:path";

export type StateDoc = { value: unknown; rev: number; seq: number; updatedAt: string; updatedBy: string };
export type AccountRecord = {
  id: string;
  email: string;
  passwordHash: string;
  /**
   * "superadmin" runs the whole platform; "admin" owns one business (tenant);
   * "installer" sets up businesses for clients and belongs to none of them (tenantId is "").
   */
  role: "admin" | "superadmin" | "installer";
  /** The business (tenant) this account belongs to ("" for an installer). */
  tenantId: string;
  /** One-time "set your password" link for a client an installer handed a business to. */
  setupToken?: string;
  setupTokenExpiresMs?: number;
  /** What the link lets them change: their password (default), their email, or both. */
  setupAllows?: "password" | "email" | "both";
  /** They asked for a new password and no link could be sent: it waits under Super admin → Requests. */
  resetAskedAt?: string;
  /** Set until the client has chosen their own password (an installer made the account). */
  passwordPending?: boolean;
  /** The default password their installer may read, sealed (defaultLogin.ts). Gone once they choose their own. */
  defaultPassword?: string;
  /** A client of an installer confirmed with a code sent to their phone: they may set where the money goes (moneyCode.ts). */
  moneyOk?: boolean;
  moneyCode?: { code: string; untilMs: number; tries: number; askedAt: string; sent: boolean };
  createdAt: string;
  lastLoginAt?: string;
  /** Sign-ins from before this moment no longer count (the super admin gave the account a new password). */
  signedOutAt?: string;
  /** Owner's name and business, given when they registered. */
  name?: string;
  businessName?: string;
  /** WhatsApp number given at sign-up (for the owners' group invite and support). */
  whatsapp?: string;
  /** Phone number: owners can sign up with a phone and no email, and sign in with either. */
  phone?: string;
  /** Up to two more emails (Profile settings). Any of them signs in; `email` stays the primary. */
  extraEmails?: string[];
};
export type TenantRecord = {
  id: string;
  /** Short public code (used in links); never reveals anything else. */
  tag: string;
  name: string;
  ownerAccountId: string | null;
  createdAt: string;
  status: "active" | "suspended";
  suspendedAt?: string;
  suspendedReason?: string;
  /** Private notes written by the super admin. */
  notes?: string;
  /** The web address name the owner chose (Settings -> Sites), e.g. "jnetwifi". Unique on the platform. */
  handle?: string;
  /** HotspotPro plan set by the super admin. "Pro" unlocks premium options (e.g. hiding "Powered by Great PJ Enterprise"). */
  plan?: "Standard" | "Pro";
  /** Set by the super admin: the "Powered by" line on this business's portals, whatever the business chose. */
  poweredByOverride?: { show: boolean; name: string } | null;
  /**
   * When online access stays paid until (ms). Unset means the business is still in its
   * free trial, counted from createdAt. The router locks the captive portal after this,
   * plus a short grace period.
   */
  accessUntilMs?: number;
  /** How it pays HotspotPro (see pricing.ts): missing = the share of sales. */
  billPlan?: "percent" | "flat";
  /** The last flat-fee payment, and up to when the SMS service is paid on it. */
  flat?: { fromMs: number; smsUntilMs?: number };
  /** Flat fee: each router's own subscription (see routerSubs.ts). */
  routerSubs?: import("./routerSubs").RouterSub[];
  /** Super admin: this business uses HotspotPro without paying the subscription. */
  freeAccess?: { at: string; by: string } | null;
  /** Super admin: an account made only for testing. It sees the features that are not released yet. */
  testing?: { at: string; by: string } | null;
  /** One-time extras paid for or given. */
  extras?: Partial<Record<"remote" | "balancing" | "brand" | "wishes", { at: string; amount: number }>>;
  /** Routers (ip) the owner switched load balancing on for. */
  balancingChosen?: string[];
  /** Sales written down day by day for the bill. */
  salesLedger?: Record<string, import("./pricing").LedgerDay>;
  /** Paid twice by accident: taken off the next bill. */
  billCredit?: number;
  /** SMS bought from (or given by) the platform: what is left, and everything ever added. */
  smsCredit?: { left: number; added: number };
  /** What online buyers are texted, and the sender name it comes from (buyerSms.ts). */
  buyerSms?: import("./buyerSms").BuyerSms;
  /** Site blocking add-on: paid up to this time (Super admin charges for it separately). */
  siteBlockUntilMs?: number;
  /** The browsers each person of this business has signed in on, hashed (signInDevices.ts). */
  signInDevices?: Record<string, string[]>;
  /** The installer account that built this business for its owner (see installerAccess.ts). */
  installerId?: string;
  /** The connection with that installer ended, and who ended it. Only the super admin can bring it back. */
  installerLeft?: "installer" | "client";
  /** "setup" while the installer is still building it; "done" once handed to the owner. */
  handover?: "setup" | "done";
  handedOverAt?: string;
  /** Help access the owner gave their installer. untilMs null = until the owner turns it off. */
  support?: { mode: "view" | "edit"; untilMs: number | null; grantedAt: string } | null;
  /** Parts of the dashboard the installer keeps away from the owner (installerAccess.ts). Configuration always is. */
  clientOff?: import("./installerAccess").ClientPerm[];
  /** The super admin switched off setting up their own online payments, for a business an installer built (moneyCode.ts). */
  payOff?: boolean;
  /** The one-time code the owner gives their installer (or presses Confirm) to let them in again. */
  supportCode?: { code: string; untilMs: number; tries: number };
  /** When the installer last asked the owner for help access. */
  supportRequestedAt?: string;

  /** The business whose referral link this one signed up with (see referrals.ts). */
  referredBy?: string;
  referredAt?: string;
  /** Commission this business earned from the businesses it referred. */
  referralEarnings?: ReferralEarning[];
  /** Withdrawals this business asked for from its referral earnings. */
  referralWithdrawals?: ReferralWithdrawal[];
};
export type ReferralEarning = { id: string; at: string; fromTenantId: string; fromName: string; months: number; paid: number; commission: number };
export type ReferralWithdrawal = { id: string; at: string; amount: number; method: string; account: string; accountName: string; status: "pending" | "paid" | "rejected"; note?: string; settledAt?: string };
export type AuditEntry = {
  id: string;
  at: string;
  type: string;
  text: string;
  tenantId?: string | null;
  actor?: string | null;
  ip?: string | null;
  /** Who did it: a business, an agent or the super admin (older entries: worked out from the actor). */
  who?: Actor["who"];
};
/** The signed-in person behind the request being answered. noted: something was already written down for it. */
export type Actor = { who: "super" | "business" | "agent"; by: string; noted: boolean };
export type WebhookEvent = {
  id: string;
  source: "hubtel" | "whatsapp" | "other";
  /** The business the callback belonged to (when it could be worked out). */
  tenantId?: string | null;
  receivedAt: string;
  verified: boolean;
  headers: Record<string, string>;
  body: unknown;
};

export type PendingProvision = {
  config: Record<string, unknown>;
  createdAt: string;
  fetchedAt?: string;
  doneAt?: string;
};

export type PaymentRecord = {
  id: string; // our reference, also sent to the gateway as ClientReference
  gateway: string; // "hubtel" | "paystack" | "sandbox"
  status: "pending" | "paid" | "failed" | "expired";
  amount: number;
  currency: string;
  phone: string;
  network: string;
  packageId: string;
  packageName: string;
  routerIp: string | null;
  buyerType: "self" | "other" | "device";
  recipientPhone: string | null;
  deviceMac: string | null;
  providerTxId?: string;
  /** Paystack Telecel: waiting for the code the customer got on their phone. */
  needsOtp?: boolean;
  /** Did the text with the voucher code go out? Not set while it is being sent. */
  sms?: "sent" | "failed";
  /** Paystack Nigeria: the one-time bank account the customer pays into. */
  transfer?: { bank: string; accountNumber: string; accountName: string; amount: number; expiresAt: string | null; narration?: string };
  failureReason?: string;
  /** Less than the price arrived: never turned into a voucher by itself. */
  underpaid?: boolean;
  /** When the gateway was last asked about it in the background. */
  askedAt?: number;
  /** More time and data for this voucher instead of a new one. voucherCode is then the sale's own record. */
  topUpFor?: string;
  /** The customer wants it to renew by itself; and: this payment was started by auto renew. */
  autoRenew?: boolean; auto?: boolean;
  voucherCode?: string;
  voucherPassword?: string | null;
  commissionRate?: number;
  commission?: number;
  createdAt: string;
  paidAt?: string;
  /** Typed by the buyer if they wanted to. For the platform only, like the phone. */
  email?: string;
  /** The buyer ticked "Send me offers" at checkout (consent for offers by SMS, WhatsApp or email). */
  marketingOptIn?: boolean;
  /** Which payment account the money went into ("Main account", "Site …", "Router …"). */
  paidTo?: string;
  log: { at: string; text: string }[];
};

export type SmsRecord = {
  id: string;
  to: string;
  text: string;
  gateway: string;
  status: "sent" | "failed" | "skipped";
  detail: string;
  createdAt: string;
  /** Set when an agent sent it from their SMS page, so their history shows only their own texts. */
  agentId?: string;
};

export type RadiusSession = {
  id: string; // Acct-Session-Id
  username: string;
  routerIp: string;
  startedAt: string;
  updatedAt: string;
  stoppedAt?: string;
  /** Ended because the customer logged out. */
  byCustomer?: boolean;
  bytesIn: number;
  bytesOut: number;
  seconds: number;
  callingStation?: string;
  framedIp?: string;
  /** Which router sent it: its name (RADIUS NAS-Identifier) and its own address (NAS-IP-Address). */
  nasIdentifier?: string;
  nasIp?: string;
  /** Came through a Ruijie or cloud gateway: that router row's ip, and the access point's MAC when it says so. */
  gatewayIp?: string;
  apMac?: string;
  /** Latest speed seen for this session, in bytes per second (worked out from the last two accounting updates). */
  rateDown?: number;
  rateUp?: number;
  /** Sample data made by the "test with sample traffic" button; never real. */
  simulated?: boolean;
  simRate?: { down: number; up: number };
};

/** Data used in one hour (UTC) by the sessions of one router. down = to the customer, up = from the customer. */
export type UsageBucket = { down: number; up: number; starts: number };
/** A router as the RADIUS server sees it: where its packets came from and what it calls itself. */
export type NasInfo = { source: string; identifier?: string; ip?: string; simulatedFor?: string; lastSeen: string };

type TenantDb = {
  payments: Record<string, PaymentRecord>;
  smsLog: SmsRecord[];
  radiusSessions: Record<string, RadiusSession>;
  /** nasKey -> UTC hour ("2026-10-13T21") -> data used that hour */
  usage: Record<string, Record<string, UsageBucket>>;
  nas: Record<string, NasInfo>;
  /** nasKey -> router ip, set by hand when a router's packets can't be matched automatically */
  nasLinks: Record<string, string>;
  /** setup token -> when that router last asked for its internet on/off instruction */
  beats: Record<string, string>;
  /** setup token -> the last time the router went quiet for more than 2 minutes and then came back */
  outages: Record<string, { from: string; to: string }>;
  /** setup token -> every time the router went quiet and came back (last 8 days), for the on/off bar */
  outageLog?: Record<string, { from: string; to: string }[]>;
  provisioning: Record<string, PendingProvision>;
  /** setup token -> RouterOS commands the owner queued from the site (newest first) */
  jobs?: Record<string, RouterJob[]>;
  /** setup token -> the router's own log, as it sent it at check-in (oldest first, capped) */
  routerLogs?: Record<string, RouterLogLine[]>;
  seq: number;
  state: Record<string, StateDoc>;
  /** voucher code (lower case) -> each time it was online on a router, oldest first (for its on/off bar) */
  voucherSpells?: Record<string, VoucherSpell[]>;
  /** When data was last cleared: browsers holding a copy from before it throw that copy away (access.ts, stateScope). */
  clearedAt?: string;
  /** When the business was last emptied completely: its agents and staff signed in before it are signed out. */
  emptiedAt?: string;
};

/** One stretch of a voucher being online on a router. No `off` while it is still online. */
export type VoucherSpell = { on: number; off?: number; router: string; /** Data in this stretch, from the router's traffic reports. */ bytes?: number };

export type ReleaseRecord = {
  id: string; at: string; by: string;
  kind: "push" | "revert";
  /** Live version before and after (git commits). */
  from: string; to: string;
  /** First line of each change it brought (push) or took away (revert). */
  changes: string[];
  /** For a push: set when it has been reverted. */
  revertedAt?: string;
};

/** A notice the super admin shows on the public website and/or inside every business dashboard. */
export type AnnouncementRecord = {
  id: string;
  title: string;
  message: string;
  /** Optional button: where it goes and what it says. */
  linkUrl?: string;
  linkLabel?: string;
  /** Who sees it. */
  onSite: boolean;
  onDashboards: boolean;
  /** The WiFi login page customers see on the businesses' routers. */
  onPortals?: boolean;
  /** Only these businesses (dashboards and captive portals). Empty or missing: every business. */
  tenantIds?: string[];
  /** Switched on by the super admin. Also limited by startsAt / endsAt when set (ISO dates). */
  active: boolean;
  startsAt?: string;
  endsAt?: string;
  /** What it is (colour and icon): info (missing), greeting, advert, alert or maintenance. */
  kind?: "info" | "greeting" | "advert" | "alert" | "maintenance";
  /** How it shows: a strip across the top (missing), a pop-up, or a card in the corner. */
  display?: "strip" | "popup" | "corner";
  /** false = people cannot close it while it runs. */
  dismissible?: boolean;
  /** Optional picture (mostly adverts): a web address or an uploaded JPEG data URL. */
  imageUrl?: string;
  /** Optional sticker (an emoji), something falling over the page, and a short uploaded video (its path in the file store). */
  sticker?: string;
  effect?: "snow" | "confetti" | "hearts";
  video?: string;
  createdAt: string;
  updatedAt: string;
  by: string;
};

/** One lesson of a course: a video and/or written notes. */
export type LessonRecord = {
  id: string; title: string; videoUrl?: string; notes?: string;
  /** A free preview: anyone can watch it before paying for the course. */
  preview?: boolean;
};

/** Where the full course is also hosted (Skool, YouTube, TikTok…), shown to learners on the course. */
export type CoursePlatformLink = { name: string; url: string };

/** Someone who signed up to learn (separate from business accounts; they never reach a hotspot dashboard). */
export type LearnerRecord = {
  id: string;
  name: string;
  /** They sign in with the email or the phone number; "" when they gave only a number. */
  email: string;
  phone?: string;
  /** The course language they prefer: English or Twi. */
  language?: string;
  passwordHash: string;
  createdAt: string;
  lastSeenAt?: string;
  suspended?: boolean;
};

/** A learner's place on a course. "pending" waits for payment; "active" can open the lessons. */
export type EnrolmentRecord = {
  id: string;
  learnerId: string;
  courseId: string;
  status: "pending" | "active";
  createdAt: string;
  activatedAt?: string;
  /** How access was given: free course, Paystack payment, or by the super admin. */
  via?: "free" | "paystack" | "admin";
  amount?: number;
  reference?: string;
  /** When the payment with this reference was started, and earlier tries that were not seen as paid. */
  startedAt?: string;
  tried?: string[];
  /** Lesson ids the learner marked done. */
  done?: string[];
};

export type TeamMemberRecord = {
  id: string; name: string; role: string;
  /** A web address, or an uploaded photo kept as a small JPEG data URL (served by /api/site-image). */
  photoUrl?: string; bio?: string;
  phone?: string; email?: string; whatsapp?: string;
};

/** Prices (GH₵) behind the Hotspot Plan estimator. */
export type PlanPrices = {
  router: number; accessPoint: number; poeSwitch: number; apsPerSwitch: number;
  cablePerMeter: number; cableMetersPerAp: number; installPerAp: number; setupFee: number; validDays: number;
  /** How far (metres) one access point reaches; spreads APs over the area. */
  apReachMeters: number;
  /** Longest network cable run (metres); points beyond it need a wireless link. */
  maxCableMeters: number;
  /** One wireless point-to-point link (a pair of radios). 0 = priced at the site survey. */
  p2pLink: number;
  /** An outdoor access point, for "Outdoors" and half of "Both". 0 = use the access point price. */
  outdoorAccessPoint: number;
  /** Starlink kits with their mount, for "I want Starlink". 0 = not offered on the form. */
  starlinkMini: number;
  starlinkStandard: number;
  /** "Choose for me" picks Starlink Mini up to this many users, Standard above. */
  starlinkMiniMaxUsers: number;
  /** One power backup (UPS) for each switch location, for "Frequent power cuts". 0 = not offered. */
  powerBackup: number;
  /** A pole or mount put up for each outdoor access point, when asked for. 0 = not offered. */
  polePerAp: number;
  /** Transport to the site, once per job. 0 = not on the invoice. */
  transport: number;
  /** How far (metres) one OUTDOOR access point covers (300 m): each 300 m is one more access point. */
  outdoorReachMeters: number;
  /** A PoE adapter for each access point. 0 = not on the invoice. */
  poe: number;
  /** A short network cable (2-3 m), and how many each access point needs. */
  patchCable: number;
  patchPerAp: number;
  /** Devices that link the access points (with 2 or more, one for each access point).
   *  p2pLink is a point-to-point device; 0 = not offered (point-to-point is priced after the survey). */
  p2mpDevice: number;
  sectorDevice: number;
  omniDevice: number;
};
/** A Starlink monthly subscription people can add to their plan (Super admin → Website → Hotspot Plan). */
export type PlanSubscription = { id: string; name: string; price: number };
/** The answers on "Work it out for me": where people use the WiFi, the internet and the power. */
export type PlanChoices = {
  place: "indoor" | "outdoor" | "both";
  internet: "want" | "have";
  starlink: "mini" | "standard" | "auto";
  power: "stable" | "cuts";
  /** Buildings or blocks, and floors in the tallest one (more access points indoors). */
  buildings?: number;
  floors?: number;
  /** A chosen Shop access point / router (product id), or unset for our usual one. */
  apProductId?: string;
  routerProductId?: string;
  /** Outdoor access points need poles or mounts put up. */
  poles?: boolean;
  /** When they want it: now, within a month, later, or just checking prices. */
  when?: "now" | "month" | "later" | "checking";
  /** Their budget in GH₵ (optional, for the follow-up call). */
  budget?: number;
  /** Anything else about the site. */
  notes?: string;
  /** Landmark or GPS, to find the site. */
  landmark?: string;
  /** Where the place is, from the phone's own location (degrees; accuracy in metres). */
  gps?: { lat: number; lng: number; accuracy?: number };
  /** Which devices link the access points: point-to-point, point-to-multipoint, 120° sector or 360° omni. */
  linkType?: "p2p" | "p2mp" | "sector" | "omni";
  /** A Starlink monthly subscription (a PlanSubscription id). */
  subscriptionId?: string;
  /** Indoors: what the place looks like (rooms, walls, floors). */
  indoorInfo?: string;
  /** Short videos of the place, uploaded to storage (paths in the plan-videos bucket). */
  videos?: string[];
  /** Or a link to a video (WhatsApp, Google Drive, YouTube). */
  videoLink?: string;
};
export type PlanType = { id: string; name: string; description: string; usersPerAp: number; defaultUsers: number };
/** One invoice (estimate) someone got from the Hotspot Plan page. */
export type EstimateRecord = {
  /** The shop account and browser it was made with. */
  customerId?: string; device?: string;
  id: string; number: string; createdAt: string; validUntil: string;
  name: string; phone: string; email?: string; location?: string;
  /** The region of Ghana the hotspot is in. */
  region?: string;
  typeId: string; typeName: string; users: number;
  /** The answers on "Work it out for me". */
  choices?: PlanChoices;
  /** How the invoice was made: worked out from users and distance, a ready-made setup, or items picked one by one. */
  mode?: "calculator" | "package" | "custom";
  /** Metres from where the internet comes in to the farthest spot (0 = one building). */
  distance?: number;
  /** What the sums worked out, shown on the invoice. */
  summary?: { aps: number; switches: number; cableMeters: number; links: number };
  lines: Array<{ item: string; qty: number; unit: string; price: number; total: number }>;
  total: number;
  /** What the setup also needs but has no price yet, so it is not in the total. */
  notPriced?: string[];
  /** Charges left out of the total, agreed with the installer (service, poles, transport). */
  separate?: string[];
};
/** Someone who helped build the system, shown at the bottom of the landing page once published. */
export type BuilderRecord = {
  id: string; name: string; role: string;
  /** A few words about them, what they have done here, and their qualifications. */
  about?: string; work?: string; qualifications?: string;
  /** Their own page or profile (https). */
  link?: string;
  /** Uploaded photo (data URL), served by /api/site-image?builder=. */
  photo?: string;
  status: "draft" | "published" | "archived"; updatedAt: number;
};

/** A ready-made hotspot setup on the Hotspot Plan page (Super admin → Hotspot plans), e.g.
 *  "Community standard · 2 access points". Each line is an item from the plan catalog (base:router,
 *  base:accessPoint… or shop:<product id>) and how many: once, per access point or per PoE switch. */
export type PlanPackageRecord = {
  id: string; name: string; description: string;
  /** Access points in this setup; with chooseAps the customer picks the number (at least this many). */
  aps: number; chooseAps?: boolean;
  /** per: once, per access point, per PoE switch (more than 4 access points), per link device
   *  (with 2+ access points, one for each) or per cable run (one for each access point and link device). */
  lines: Array<{ key: string; qty: number; per: "job" | "ap" | "switch" | "link" | "run" }>;
  /** Plan level shown as a tag: Mini, Standard, Pro or Pro+. */
  tier?: string;
  /** The kind of place it is for (a Hotspot Plan type id, e.g. pt_estate, pt_school, pt_hostel). */
  placeTypeId?: string;
  /** About how many users it serves. */
  users?: number;
  /** What is included and how it is set up, shown under "See details". */
  details?: string;
  /** Up to 4 photos (uploaded data URLs), served by /api/plan/image. */
  photos?: string[];
  /** A video of a setup like this (a YouTube link or a direct video file link). */
  videoUrl?: string;
  /** Published: shown on the Hotspot Plan page and the landing page. Unset = shown. */
  show?: boolean;
};

/** ISP subscriptions (Super admin → ISP subscriptions). */
export type IspSettings = {
  /** Taking payments at all (landing page, /isp and the business dashboard). */
  on: boolean;
  /** Show the ISP subscription section and menu item on the landing page. */
  landing: boolean;
  /** HotspotPro's fee, a % of the bill, added on top. */
  feePercent: number;
  /** Internet providers people can pay; Starlink first. */
  providers: Array<{ id: string; name: string }>;
};
/** One payment for an ISP subscription. HotspotPro then pays the provider and marks it forwarded. */
export type IspPaymentRecord = {
  reference: string; at: string; months: number;
  /** The provider's bill for those months, HotspotPro's fee, and what the customer paid (bill + fee). */
  bill: number; fee: number; total: number; currency: string;
  channel: string; auto: boolean;
  /** Paid on to the provider by the super admin. */
  forwardedAt?: string; forwardedBy?: string; forwardNote?: string;
};
export type IspSubscriptionRecord = {
  id: string;
  /** Secret in the customer's link (/isp?id=…&k=…) so they can pay without an account. */
  key: string;
  providerId: string;
  /** Their account with the provider (Starlink: account number like ACC-1234-5678-90, and the account email). */
  accountNumber: string; accountEmail?: string;
  /** A name for it, e.g. "Shop Starlink". */
  label?: string;
  name: string; phone: string; email?: string;
  /** Set when a business adds it from its dashboard. */
  tenantId?: string;
  /** The monthly bill (GH₵), as on the provider's app or invoice. */
  monthlyBill: number;
  /** The provider service is paid up to this date (their next bill date). */
  paidUntil: string;
  autoRenew: boolean; months: number;
  authorization?: { code: string; email: string; channel: string; label: string; reusable: boolean } | null;
  momoPhone?: string;
  /** Payments started and not yet confirmed: what each must come to. */
  pending?: Array<{ reference: string; months: number; bill: number; fee: number; total: number; auto?: boolean; at: string }>;
  payments: IspPaymentRecord[];
  /** Last reminder step sent (d7, d3, d1, d0, o1…o14) for the current paidUntil. */
  reminded?: string; remindedFor?: string;
  lastAttemptAt?: string; lastResult?: string;
  createdAt: string; updatedAt: string;
};

/** An item for sale in the public Shop (Super admin → Shop). */
export type ShopProductRecord = {
  id: string; name: string; category: string; price: number; oldPrice?: number;
  /** The maker, shown as a tag on the card (e.g. MikroTik, Cudy, Ruijie). */
  brand?: string;
  /** A promotion: this price instead, from and until these days (YYYY-MM-DD; either can be left open). */
  promoPrice?: number; promoFrom?: string; promoUntil?: string;
  /** A bundle: the Shop items in it and how many of each. Selling one takes these out of stock. */
  bundle?: Array<{ productId: string; qty: number }>;
  description: string;
  /** A photo: an uploaded data URL, or a picture on this site such as /routers/hap-ax3.webp. */
  photoUrl?: string;
  /** How many are left; null = not counted. */
  stock: number | null;
  /** One of the first suggestions, with a price the super admin has not checked yet: shown without a price, and not sold. */
  starter?: boolean;
  show: boolean; createdAt: string; updatedAt?: string;
};
/** The Shop's discount for ordering on the site: percent off, from an order total up, until a day (all day). */
export type ShopOffer = { on: boolean; percent: number; minTotal: number; until?: string; label: string };

/** An order someone placed in the public Shop. Paid on delivery or by arrangement: no money moves here. */
/** Someone with a shop account: no password, the phone number is what they typed. */
export type ShopCustomerRecord = {
  id: string; name: string; phone: string; createdAt: string; seenAt: string;
  /** How they want to be reached, and whether (and since when) they agreed to offers. */
  reach: "both" | "sms" | "whatsapp"; offers: boolean; offersAt?: string;
  lastTextAt?: string;
};

/** A Mobile Money number or bank account the platform's Paystack pays out to (payAccounts.ts). */
export type PayAccountRecord = {
  id: string; label: string; kind: "momo" | "bank"; bankCode: string; bank: string; number: string; name: string;
  /** Paystack itself named the holder. */
  checked?: boolean;
  /** Paystack's code for it, and which Paystack account it belongs to. */
  code: string; keyTag: string; createdAt: string;
};
/** A payment and the account it went to; "wanted" when that is not the one it was meant for. */
export type PayLandedRecord = { reference: string; at: string; kind: string; what: string; amount: number; currency: string; account: string; wanted?: string };

export type ShopPay = { momo?: { network: string; number: string; name: string }; bank?: { bank: string; account: string; name: string } };

export type ShopOrderRecord = {
  /** The shop account and browser it was made with. */
  customerId?: string; device?: string;
  id: string; number: string; createdAt: string;
  name: string; phone: string; email?: string; region: string; address: string; note?: string;
  items: Array<{ productId: string; name: string; price: number; qty: number; total: number; parts?: Array<{ productId: string; qty: number }> }>;
  /** Before the shop's online discount, and that discount (only when there was one). */
  subtotal?: number; discount?: { label: string; percent: number; amount: number };
  total: number;
  /** The currency of the prices above. */
  currency?: string;
  status: "new" | "confirmed" | "shipped" | "delivered" | "cancelled";
  updatedAt?: string;
  /**
   * How the buyer pays: online with Paystack (card or Mobile Money) at checkout, on delivery, or "transfer": they send the
   * money to the shop's own MoMo or bank account and type the transaction ID (reference, at saidAt). The super admin
   * looks for the money and marks it paid, or failed when it is not there.
   */
  payment?: { method: "online" | "delivery" | "transfer"; status: "pending" | "paid" | "failed"; reference?: string; amount?: number; channel?: string; paidAt?: string; saidAt?: string; /** Online: when this try was started, and the references of earlier tries. */ startedAt?: string; tried?: string[] };
  /** Where to deliver, from the buyer's phone when they pressed "Use my location". */
  gps?: { lat: number; lng: number; accuracy?: number };
  /** When the super admin was told about it, and reminded that it is still to be delivered. */
  alert?: { at?: string; tries?: number; lateAt?: string; lateTries?: number };
};

/** Someone who applied to be a certified installer (public Certified Installers page). */
export type InstallerApplicationRecord = {
  /** The HotspotPro account that applied (applications come from inside the dashboard). */
  accountId?: string;
  id: string; name: string; business?: string; phone: string; email?: string;
  region: string; town?: string; brands: string[]; experience?: string; photoUrl?: string;
  status: "pending" | "approved" | "rejected"; createdAt: string; decidedAt?: string;
};

/** A rating of one device, written by a signed-in account and shown once the super admin approves it. */
export type DeviceReviewRecord = {
  id: string; accountId: string; name: string; device: string; stars: number; text: string;
  status: "pending" | "approved" | "rejected"; createdAt: string; decidedAt?: string;
};

/** Someone who subscribed to updates on the public Subscribe page. */
export type SubscriberRecord = { id: string; name: string; email?: string; phone?: string; topics: string[]; createdAt: string; updatedAt?: string };

/** Landing page settings the super admin controls (Super admin → Website). */
export type SiteSettings = {
  /** Built-in menu items shown or hidden. Missing = shown. */
  nav?: Record<string, boolean>;
  /** Parts of the landing page switched on or off (see LANDING_PARTS). Missing = shown. */
  sections?: Record<string, boolean>;
  /** Extra menu items for pages to come (or any link). */
  customNav?: Array<{ id: string; label: string; url: string; show: boolean; comingSoon: boolean }>;
  /** The pricing shown on the landing page. */
  pricing?: { freeMonths: number };
  /** Old single team list (kept for reading; new saves use teams). */
  team?: TeamMemberRecord[];
  /** The teams shown on the public Team & Support page, each with its own people. */
  /** onSite / onDashboards: where the team shows (missing = shown). */
  teams?: Array<{ id: string; name: string; members: TeamMemberRecord[]; onSite?: boolean; onDashboards?: boolean }>;
  /** Where the Shop menu item goes (the super admin's own e-commerce site). Empty = "Soon". */
  shopUrl?: string;
  /** Prices used by the public Hotspot Plan estimator. */
  planPrices?: PlanPrices;
  /** The kinds of hotspot people can plan (shop, hostel, estate…). */
  planTypes?: PlanType[];
  /** Starlink monthly subscriptions offered on the Hotspot Plan page. */
  planSubs?: PlanSubscription[];
  /** Questions and answers in the landing page FAQ. */
  faq?: Array<{ id: string; q: string; a: string }>;
  /** What people can subscribe to on the Subscribe page. */
  subscribeTopics?: Array<{ id: string; label: string }>;
  /** How customers reach support (Team & Support page). Empty fields are not shown. */
  support?: { whatsapp?: string; email?: string; phone?: string; hours?: string };
};

/** A course the super admin lists on the public Learn page. */
export type CourseRecord = {
  id: string;
  title: string;
  summary: string;
  level: string;
  /** e.g. "Online", "In person · Accra", "Online videos". */
  format?: string;
  /** e.g. "4 weeks", "2 days". */
  duration?: string;
  /** Price in cedis; 0 means free. */
  price: number;
  /** Optional start date (ISO). */
  startsAt?: string;
  /** Where "Enroll" goes: a form, WhatsApp, a video playlist… When empty the site's support contact is used. */
  enrollUrl?: string;
  enrollLabel?: string;
  /** Optional picture (a web address). */
  imageUrl?: string;
  /** The language the course is taught in: English or Twi. */
  language?: string;
  /** A short snippet video anyone can watch before paying. */
  previewUrl?: string;
  /** The full course hosted elsewhere too (Skool, YouTube, TikTok…), for learners on the course. */
  platforms?: CoursePlatformLink[];
  /** Shown on the Learn page. */
  published: boolean;
  /** Lessons, in order, opened by enrolled learners in their learning dashboard. */
  lessons?: LessonRecord[];
  createdAt: string;
  updatedAt: string;
  by: string;
};

export type VaultItem = { data: string; last4: string; at: string };

type Root = {
  version: 2;
  /** Platform settings the super admin controls. */
  platform: {
    signupOpen: boolean; ownersGroupLink?: string; installersGroupLink?: string; agentsGroupLink?: string;
    /** Who was texted a WhatsApp group link, by "<kind>:<phone key>" (groupInvites.ts). */
    groupInvites?: Record<string, { at: string; link: string }>;
    /** Account keys pasted by the super admin, encrypted (vault.ts). */
    vault?: Record<string, VaultItem>;
    /** Remote WinBox: router (setup token) -> its own port on the shared address. Kept here, where no business can change it. */
    winboxPorts?: Record<string, number>;
    /** AI support is switched off (Super admin → Help tickets), also while a key is saved. */
    aiOff?: boolean;
    /** The small web address on printed vouchers is switched on (Super admin → Settings). Missing = off. */
    watermarkOn?: boolean;
    /** The address platform emails come from, e.g. HotspotPro <hello@example.com>. */
    mailFrom?: string;
    /** The flat fee: one router for a month (missing = HOTSPOTPRO_MONTHLY_FEE), and the one before it for payments already started. */
    monthlyFee?: number;
    /** The ways to pay and the extras (Super admin → Receive payments; see pricing.ts). */
    pricing?: import("./pricing").PricingSettings;
    /** The accidental free years were taken back (freeYearReset.ts): runs once. */
    freeYearsReset?: { at: string; count: number };
    /** Leftover example texts were taken out of the businesses (examples.ts): runs once. */
    examplesTidied?: { at: string; count: number };
    monthlyFeeBefore?: { price: number; untilMs: number };
    /** What a new owner, agent or installer is sent when the account is created (groupInvites.ts). */
    welcome?: Record<string, { sms: boolean; email: boolean; text: string }>;
    /** Texts with the code to people who buy a voucher online, from the platform's own account. Missing = on. */
    textBuyersOff?: boolean;
    /** Texts to business owners the platform does not send (ownerTexts.ts). Missing = all are sent. */
    ownerTextsOff?: string[];
    /** The super admin's own words for a router or an access point that is off (ownerTexts.ts). Missing = the first wording. */
    alertWords?: { router?: string; ap?: string };
    /** SMS sold to businesses that have no SMS company of their own. */
    smsBundles?: { id: string; sms: number; price: number }[];
    /** WhatsApp through Arkesel KOVA IQ (see whatsappSend.ts); the token is in the vault. */
    whatsapp?: import("./whatsappSend").WhatsAppSettings;
    /** Who was sent a welcome, by "<sms|mail>:<kind>:<phone key or email>". */
    welcomed?: Record<string, string>;
    /** Business web addresses open a public page (super admin switch; off until switched on). */
    publicPages?: boolean;
    /** New features released to every business (see features.ts). Missing = not released: super admin only. */
    features?: Record<string, { released: boolean; at?: string; by?: string; checks?: string[]; tenants?: string[] }>;
    /** People who typed their email or number to sign up and have not opened their link yet (signups.ts). */
    signups?: { hash: string; email: string; phone: string; country?: string; ref?: string; next?: string; expires: number }[];
    /** Owners' gateway requests the super admin has dealt with ("tenantId:requestId"). */
    handledRequests?: string[];
    /** Email the super admin when a new business signs up (on unless switched off). */
    signupAlerts?: boolean;
    /** Tell the super admin when any business's router or network device goes off (superAlerts.ts). */
    deviceAlerts?: { sms?: boolean; email?: boolean; phone?: string };
    /** Tell the super admin about shop orders, and how many hours they have to deliver (shopAlerts.ts). */
    orderAlerts?: { sms?: boolean; email?: boolean; phone?: string; hours?: number; /** Digits with the country code: buyers send their invoice here. */ whatsapp?: string };
    /** The currency the Shop's prices are in. Missing = the platform's payment currency. */
    shopCurrency?: string;
    /** Updates pushed from the test copy to all businesses, and reverts, newest last. */
    releases?: ReleaseRecord[];
    /** Announcements and adverts, newest first. */
    announcements?: AnnouncementRecord[];
    /** The greeting that came with the update is in the list above now (or was deleted). */
    firstGreetingSaved?: boolean;
    /** The holiday calendar: what was switched off or changed, and days added (holidays.ts). Missing = all on. */
    holidays?: import("./holidays").HolidaySettings;
    /** Help tickets from business owners to the super admin, newest first (see chat.ts). */
    supportTickets?: import("./chat").OwnerTicket[];
    /** Courses on the public Learn page, in the order shown. */
    courses?: CourseRecord[];
    /** Learning accounts and their course places. */
    learners?: LearnerRecord[];
    enrolments?: EnrolmentRecord[];
    /** The public website: which menu items show, extra menu links, and the pricing shown. */
    site?: SiteSettings;
    /** Applications to be a certified installer; approved ones are listed publicly. */
    installerApps?: InstallerApplicationRecord[];
    /** What installers say about the equipment they use (deviceReviews.ts). */
    deviceReviews?: DeviceReviewRecord[];
    /** Invoices (estimates) from the public Hotspot Plan page. */
    estimates?: EstimateRecord[];
    estimateSeq?: number;
    /** The public Shop: items for sale and the orders people placed. */
    shopProducts?: ShopProductRecord[];
    shopOrders?: ShopOrderRecord[];
    shopCustomers?: ShopCustomerRecord[];
    shopOrderSeq?: number;
    /** Built-in models (shopModels.ts) the super admin removed, so they do not come back. */
    shopRemoved?: string[];
    /** The shop's own MoMo and bank account, which buyers send money to themselves. */
    shopPay?: ShopPay;
    /** Receiving accounts, which one gets each kind of money, and where the latest payments went. */
    payAccounts?: PayAccountRecord[];
    payRoutes?: Record<string, string>;
    payLanded?: PayLandedRecord[];
    /** Percent off every order placed on the site. */
    shopOffer?: ShopOffer;
    /** ISP subscriptions (Starlink by default): settings and the subscriptions people pay through HotspotPro. */
    ispSettings?: IspSettings;
    ispSubs?: IspSubscriptionRecord[];
    /** Set once the Shop and Hotspot Plan were switched on at launch (siteSettings.current). */
    shopLaunched?: boolean;
    /** Certified installers were switched on once, when they got their place on the landing page. */
    installersLaunched?: boolean;
    /** Ready-made setups on the Hotspot Plan page; unset = the default Community standard setups. */
    planPackages?: PlanPackageRecord[];
    /** The people who build the system (Super admin → Our team). */
    builders?: BuilderRecord[];
    /** People who subscribed on the public Subscribe page. */
    subscribers?: SubscriberRecord[];
    /**
     * Charging businesses for their subscription. Off (the default) = free for everyone: no business is
     * locked for not paying. chargingSince: when it was last switched on (a fresh free period counts from then).
     */
    charging?: { on: boolean; since?: number };
    /** Site blocking add-on: charged or free (off), its monthly price and the free days given when charging starts. */
    siteBlock?: { on: boolean; since?: number; price?: number; freeDays?: number };
  };
  secrets: Record<string, string>;
  accounts: AccountRecord[];
  tenants: Record<string, TenantRecord>;
  data: Record<string, TenantDb>;
  events: WebhookEvent[];
  audit: AuditEntry[];
};

export const DATA_DIR = path.resolve(process.env.HOTSPOTPRO_DATA_DIR || path.join(process.cwd(), "data"));
const DB_FILE = path.join(DATA_DIR, "db.json");
const MAX_EVENTS = 1000;
const MAX_EVENT_BODY = 10_000;

type Holder = { db: Root; timer: ReturnType<typeof setTimeout> | null; hooked: boolean };
const g = globalThis as unknown as { __hotspotproDb?: Holder; __hotspotproTenant?: AsyncLocalStorage<string>; __hotspotproActor?: AsyncLocalStorage<Actor> };
const tenantStore = (g.__hotspotproTenant ??= new AsyncLocalStorage<string>());
const actorStore = (g.__hotspotproActor ??= new AsyncLocalStorage<Actor>());

function emptyTenantDb(): TenantDb {
  return { payments: {}, smsLog: [], radiusSessions: {}, usage: {}, nas: {}, nasLinks: {}, beats: {}, outages: {}, provisioning: {}, seq: 0, state: {} };
}
function emptyRoot(): Root {
  return { version: 2, platform: { signupOpen: true }, secrets: {}, accounts: [], tenants: {}, data: {}, events: [], audit: [] };
}

const newId = (prefix: string) => `${prefix}${crypto.randomBytes(5).toString("hex")}`;

/** Read an older single-business file (version 1) and turn it into the multi-business layout. */
function migrate(raw: Record<string, unknown>): Root {
  if (raw.version === 2) {
    const root = { ...emptyRoot(), ...(raw as Partial<Root>) } as Root;
    root.platform = { ...(root.platform ?? {}), signupOpen: root.platform?.signupOpen ?? true };
    return root;
  }
  const root = emptyRoot();
  const old = raw as Partial<TenantDb> & { secrets?: Record<string, string>; accounts?: Omit<AccountRecord, "tenantId">[]; events?: WebhookEvent[] };
  const tenantId = "t-main";
  const accounts = old.accounts ?? [];
  root.secrets = old.secrets ?? {};
  root.events = old.events ?? [];
  root.data[tenantId] = { ...emptyTenantDb(), ...old, provisioning: old.provisioning ?? {}, state: old.state ?? {} };
  delete (root.data[tenantId] as Partial<TenantDb> & { accounts?: unknown; events?: unknown; secrets?: unknown; version?: unknown }).accounts;
  delete (root.data[tenantId] as Partial<TenantDb> & { events?: unknown }).events;
  delete (root.data[tenantId] as Partial<TenantDb> & { secrets?: unknown }).secrets;
  delete (root.data[tenantId] as Partial<TenantDb> & { version?: unknown }).version;
  root.accounts = accounts.map((a, i) => ({ ...a, tenantId, role: i === 0 ? ("superadmin" as const) : ("admin" as const) }));
  if (accounts.length > 0 || Object.keys(old.state ?? {}).length > 0) {
    root.tenants[tenantId] = {
      id: tenantId,
      tag: "main",
      name: (accounts[0] as { businessName?: string } | undefined)?.businessName || "Main business",
      ownerAccountId: root.accounts[0]?.id ?? null,
      createdAt: root.accounts[0]?.createdAt ?? new Date().toISOString(),
      status: "active",
    };
  } else {
    delete root.data[tenantId];
  }
  return root;
}

function holder(): Holder {
  if (g.__hotspotproDb) return g.__hotspotproDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let db = emptyRoot();
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    db = migrate(JSON.parse(raw) as Record<string, unknown>);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      // Unreadable file: keep it for inspection instead of overwriting it.
      try {
        fs.copyFileSync(DB_FILE, `${DB_FILE}.corrupt-${Date.now()}`);
      } catch {
        /* nothing to keep */
      }
    }
  }
  const h: Holder = { db, timer: null, hooked: false };
  g.__hotspotproDb = h;
  if (!h.hooked) {
    h.hooked = true;
    process.on("exit", () => flushNow());
  }
  return h;
}

// ---- tenants (businesses) -----------------------------------------------------------

/** Run something as one business. Everything inside (including awaits) sees only that business's data. */
export function withTenant<T>(tenantId: string, fn: () => T): T {
  return tenantStore.run(tenantId, fn);
}
/** Run something as the work of one person: what it logs is marked as theirs. */
export function withActor<T>(actor: Actor | null, fn: () => T): T {
  return actor ? actorStore.run(actor, fn) : fn();
}
export function currentTenantId(): string | null {
  return tenantStore.getStore() ?? null;
}
/** The current business's data. Throws when no business is selected (a bug, never silently shared). */
function T(): TenantDb {
  const id = tenantStore.getStore();
  if (!id) throw new Error("No business is selected for this request.");
  const { db } = holder();
  if (!db.tenants[id]) throw new Error(`Unknown business ${id}.`);
  return (db.data[id] ??= emptyTenantDb());
}

export function listTenants(): TenantRecord[] {
  return Object.values(holder().db.tenants).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export function getTenant(id: string): TenantRecord | null {
  return holder().db.tenants[id] ?? null;
}
export function tenantByTag(tag: string): TenantRecord | null {
  return Object.values(holder().db.tenants).find((t) => t.tag === tag) ?? null;
}
export function createTenant(input: { name: string; ownerAccountId: string | null }): TenantRecord {
  const { db } = holder();
  let id = newId("t-");
  while (db.tenants[id]) id = newId("t-");
  const tenant: TenantRecord = {
    id,
    tag: id.slice(2),
    name: input.name,
    ownerAccountId: input.ownerAccountId,
    createdAt: new Date().toISOString(),
    status: "active",
  };
  db.tenants[id] = tenant;
  db.data[id] = emptyTenantDb();
  scheduleSave();
  saveTenantToo(id);
  return tenant;
}
export function updateTenant(id: string, patch: Partial<TenantRecord>) {
  const { db } = holder();
  if (!db.tenants[id]) return null;
  db.tenants[id] = { ...db.tenants[id], ...patch, id, tag: db.tenants[id].tag };
  noteForRouters(id);
  scheduleSave();
  return db.tenants[id];
}
/** Not a change to the business itself: neither its routers nor its open dashboards need to hear of it. */
export function setSignInDevices(id: string, person: string, devices: string[]) {
  const tenant = holder().db.tenants[id];
  if (!tenant) return;
  tenant.signInDevices = { ...tenant.signInDevices, [person]: devices };
  scheduleSave();
}
/** Permanently remove a business and everything it owns, including its accounts. */
export function deleteTenant(id: string) {
  const { db } = holder();
  delete db.tenants[id];
  delete db.data[id];
  db.accounts = db.accounts.filter((a) => a.tenantId !== id);
  db.events = db.events.filter((e) => e.tenantId !== id);
  voucherIndex = null;
  scheduleSave();
  wake(tenantStore.getStore()!);
}
/** What "clear the history" takes out of a business: what was sold, who used it, and the messages and logs. */
const HISTORY_SLICES = [
  "vouchers", "salesHistory", "loyaltyPoints", "voucherBatches", "voucherTrash", "voucherPresence", "activeUsers", "userConnectionState", "loginTickets",
  "activityLog", "alertEvents", "offerLog", "agentActivity", "agentCollections", "agentPayments", "agentPayouts", "agentEmails",
  "agentSmsLog", "agentSummaries", "agentSummarySent", "agentTickets", "agentChats", "agentVoucherAlertLog", "stockAlertState", "freeTrials", "greetingSends",
];
/**
 * Clear one business but keep its sign-in, name, web address and subscription.
 * "history": vouchers, sales, customers online, messages and logs go; routers, packages, agents and settings stay.
 * "all": everything goes, as on the day it signed up.
 */
export function clearTenant(id: string, what: "history" | "all"): boolean {
  const { db } = holder();
  const old = db.data[id];
  if (!db.tenants[id] || !old) return false;
  const at = new Date().toISOString();
  if (what === "all") {
    // The business name as sign-up saves it: it is on the WiFi login page and the vouchers.
    const brand = old.state.branding?.value as { businessName?: string; showNameOnVouchers?: boolean } | undefined;
    db.data[id] = { ...emptyTenantDb(), seq: old.seq + 1, clearedAt: at, emptiedAt: at };
    withTenant(id, () => setState("branding", { businessName: brand?.businessName || db.tenants[id].name, showNameOnVouchers: brand?.showNameOnVouchers !== false }, "server"));
  } else {
    for (const key of HISTORY_SLICES) delete old.state[key];
    Object.assign(old, { payments: {}, smsLog: [], radiusSessions: {}, usage: {}, voucherSpells: {}, routerLogs: {}, seq: old.seq + 1, clearedAt: at });
  }
  db.events = db.events.filter((e) => e.tenantId !== id);
  voucherIndex = null;
  scheduleSave();
  saveTenantToo(id);
  return true;
}
/** Run something once for every active business (used by RADIUS lookups and the super admin). */
export function forEachTenant<T>(fn: (tenant: TenantRecord) => T, opts: { includeSuspended?: boolean } = {}): T[] {
  const out: T[] = [];
  for (const tenant of listTenants()) {
    if (tenant.status === "suspended" && !opts.includeSuspended) continue;
    out.push(withTenant(tenant.id, () => fn(tenant)));
  }
  return out;
}

// ---- platform settings, audit log -----------------------------------------------------

/** The business's display name (Business profile). */
export function renameTenant(id: string, name: string) {
  const tenant = holder().db.tenants[id];
  if (!tenant || !name.trim()) return;
  tenant.name = name.trim().slice(0, 80);
  scheduleSave();
}

export function platformSettings() {
  return holder().db.platform;
}
export function setPlatformSettings(patch: Partial<Root["platform"]>) {
  const { db } = holder();
  db.platform = { ...db.platform, ...patch };
  forAllRouters += 1;
  scheduleSave();
  return db.platform;
}
export function addAudit(entry: Omit<AuditEntry, "id" | "at">) {
  const { db } = holder();
  const actor = actorStore.getStore();
  if (actor) actor.noted = true;
  // Only what this person did themselves (not what the system or a payment company did meanwhile).
  const theirs = !!actor && !!entry.actor && entry.actor === actor.by;
  const tenantId = entry.tenantId ?? tenantStore.getStore() ?? null;
  db.audit.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), ...(theirs ? { who: actor.who } : {}), ...entry, tenantId });
  if (db.audit.length > 5000) db.audit.length = 5000;
  scheduleSave();
}
export function listAudit(limit = 200, tenantId?: string) {
  const all = holder().db.audit;
  return (tenantId ? all.filter((e) => e.tenantId === tenantId) : all).slice(0, limit);
}

function writeLocal() {
  const h = g.__hotspotproDb;
  if (!h) return;
  if (h.timer) {
    clearTimeout(h.timer);
    h.timer = null;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(h.db));
    fs.renameSync(tmp, DB_FILE);
  } catch (error) {
    console.error("[hotspotpro] could not save the database:", error);
  }
}

function flushNow() {
  writeLocal();
  const h = g.__hotspotproDb;
  if (h && !saver) void pushDatabase(h.db);
}

/** The whole database, used when saving a first copy to Supabase. */
export function currentDatabase(): Root {
  return holder().db;
}

/** Replace the in-memory database with a copy loaded from Supabase. */
export function adoptDatabase(raw: unknown) {
  const h = holder();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  h.db = migrate(raw as Record<string, unknown>);
  voucherIndex = null;
}

// With Supabase, only the parts that changed are sent (splitStore.ts). The file on this server's own disk is then
// written only when it stops: that disk is wiped at every deploy anyway.
let saver: SplitSaver | null = null;
export function startSplitSaving(split: boolean, ids: string[] = []) {
  saver = new SplitSaver(() => holder().db as unknown as SplitRoot);
  saver.adopt(split, ids);
  setInterval(() => saver?.sweep(), 5_000).unref();
  return saver.saveAll();
}

/**
 * Something changed. `part` names the one part of the current business that did ("s|vouchers", "d|jobs");
 * without it every part of the business and the platform's own data are compared. `later`: statistics a router
 * sends every few seconds, saved together within 20 seconds.
 */
function scheduleSave(part?: string, later = false) {
  if (saver) {
    const tenant = tenantStore.getStore() ?? null;
    if (tenant) saver.touch(tenant, part ?? "*", later);
    if (!part) saver.touch(null);
    return;
  }
  const h = holder();
  if (h.timer) return;
  h.timer = setTimeout(flushNow, 120);
}
/** A business other than the current one changed (made, renamed, cleared). */
function saveTenantToo(id: string) {
  saver?.touch(id);
}

/** Force the pending write now, and wait for it. `stopping`: also the whole document, for older versions. */
export async function flush(stopping = false) {
  const h = g.__hotspotproDb;
  if (saver) {
    await (stopping ? saver.saveAll() : saver.run(true));
    if (stopping && h) await pushDatabase(h.db);
    return;
  }
  writeLocal();
  if (h && supabaseEnabled()) await pushDatabase(h.db);
}

// ---- app state (one JSON document per "slice", e.g. routers, vouchers) ----

export function getState(key: string): StateDoc | null {
  return T().state[key] ?? null;
}

export function getAllState(since = 0): { seq: number; docs: Record<string, StateDoc> } {
  const db = T();
  const docs: Record<string, StateDoc> = {};
  for (const [key, doc] of Object.entries(db.state)) {
    if (doc.seq > since) docs[key] = doc;
  }
  return { seq: db.seq, docs };
}

/** `later`: statistics from a router, saved together within 20 seconds. */
// ---- has anything changed that a router should hear about? (checkIn.ts) ----
/** Kept by the server about routers and people; never part of what a router is told. */
const NOT_FOR_ROUTERS = new Set(["activeUsers", "routerUserSync", "routerResync", "routerAlertState", "activityLog", "alertEvents", "agentActivity", "pppoeSync"]);
const forRouters = new Map<string, number>();
let forAllRouters = 0;
function noteForRouters(tenantId: string) {
  forRouters.set(tenantId, (forRouters.get(tenantId) ?? 0) + 1);
}
/** Goes up when this business (or the platform) changed something. */
export const routerNews = (tenantId: string) => (forRouters.get(tenantId) ?? 0) + forAllRouters;

export function setState(key: string, value: unknown, by: string, later = false): StateDoc {
  const db = T();
  if (key === "vouchers") {
    const old = db.state.vouchers?.value;
    value = stampSales(value, old, db.state.salesHistory?.value, priceMap(db.state.packages?.value, db.state.deletedPackages?.value), db.state.voucherBatches?.value, by === "server");
    // A used voucher that leaves the list keeps its sale in the reports.
    const past = pastSales(value, old, db.state.salesHistory?.value, db.state.voucherBatches?.value, undefined, by === "server" ? undefined : db.state.voucherTrash?.value ?? []);
    if (past) setState("salesHistory", past, "server");
  } else if (key === "voucherTrash" && by !== "server") {
    const past = purgedSales(value, db.state.voucherTrash?.value, db.state.salesHistory?.value, db.state.vouchers?.value);
    if (past) setState("salesHistory", past, "server");
  } else if (key === "packages" || key === "deletedPackages") {
    // Write today's prices on what was already sold before the prices can change.
    const sold = db.state.vouchers?.value;
    const stamped = stampSales(sold, sold, null, priceMap(db.state.packages?.value, db.state.deletedPackages?.value), db.state.voucherBatches?.value, true);
    if (stamped !== sold) setState("vouchers", stamped, "server");
  }
  const previous = db.state[key];
  db.seq += 1;
  const doc: StateDoc = {
    value,
    rev: (previous?.rev ?? 0) + 1,
    seq: db.seq,
    updatedAt: new Date().toISOString(),
    updatedBy: by,
  };
  db.state[key] = doc;
  if (key === "routers") tenantChanges += 1;
  if (!(NOT_FOR_ROUTERS.has(key) || (key === "routers" && by === "router"))) noteForRouters(tenantStore.getStore() ?? "");
  if (key === "vouchers") {
    const id = tenantStore.getStore();
    if (id) reindexTenantVouchers(id, value);
  }
  scheduleSave(`s|${key}`, later);
  const tenantId = tenantStore.getStore()!;
  if (smallChange(key, by, value, previous?.value)) noteSmall(tenantId, db.seq);
  else wake(tenantId);
  return doc;
}

export function deleteAllState() {
  const db = T();
  db.state = {};
  db.seq += 1;
  db.clearedAt = db.emptiedAt = new Date().toISOString();
  voucherIndex = null;
  scheduleSave();
}

// ---- accounts -------------------------------------------------------------

export function findAccountByEmail(email: string) {
  const wanted = email.trim().toLowerCase();
  if (!wanted) return null;
  // The primary email first; an account's extra emails sign in too.
  const accounts = holder().db.accounts;
  return (
    accounts.find((a) => (a.email ?? "").toLowerCase() === wanted) ??
    accounts.find((a) => (a.extraEmails ?? []).some((e) => e.toLowerCase() === wanted)) ??
    null
  );
}

/** The last 9 digits identify a phone number whatever way it was typed (0244…, +233244…, 233244…). */
export function phoneTail(phone: string): string {
  const digits = String(phone ?? "").replace(/[^0-9]/g, "");
  return digits.length >= 9 ? digits.slice(-9) : "";
}

export function findAccountByPhone(phone: string) {
  const wanted = phoneTail(phone);
  if (!wanted) return null;
  return holder().db.accounts.find((a) => phoneTail(a.phone ?? "") === wanted) ?? null;
}

/** Sign-in by email (has an @) or phone number. */
export function findAccountByLogin(login: string) {
  return login.includes("@") ? findAccountByEmail(login) : findAccountByPhone(login);
}

export function listAccounts() {
  return holder().db.accounts;
}

export function saveAccount(account: AccountRecord) {
  const { db } = holder();
  const index = db.accounts.findIndex((a) => a.id === account.id);
  if (index >= 0) db.accounts[index] = account;
  else db.accounts.push(account);
  scheduleSave();
}

// ---- webhook events -------------------------------------------------------

export function addEvent(event: WebhookEvent) {
  const { db } = holder();
  // Anyone can post to a callback address: a huge body must not end up in the saved data.
  const size = JSON.stringify(event.body ?? null).length;
  if (size > MAX_EVENT_BODY) event = { ...event, body: { note: `Too long to keep (${size} characters).` } };
  db.events.unshift({ tenantId: currentTenantId(), ...event });
  if (db.events.length > MAX_EVENTS) db.events.length = MAX_EVENTS;
  scheduleSave();
}

/** The current business's webhook callbacks. */
export function listEvents(limit = 100) {
  const id = currentTenantId();
  return holder().db.events.filter((e) => e.tenantId === id).slice(0, limit);
}
/** Every callback on the platform (super admin). */
export function listAllEvents(limit = 200) {
  return holder().db.events.slice(0, limit);
}

// ---- router setup links (registered before the router exists in the app) ---

export function registerProvision(token: string, config: Record<string, unknown>) {
  const db = T();
  const previous = db.provisioning[token];
  if (!previous) tenantChanges += 1;
  db.provisioning[token] = { ...previous, config, createdAt: previous?.createdAt ?? new Date().toISOString() };
  // Forget links older than 30 days so the file doesn't grow forever.
  const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
  for (const [key, item] of Object.entries(db.provisioning)) {
    if (Date.parse(item.createdAt) < cutoff) delete db.provisioning[key];
  }
  scheduleSave("d|provisioning");
}

/** Cancel a setup link that never finished: the paste command stops working. False when it already finished. */
export function cancelProvision(token: string): boolean {
  const db = T();
  const item = db.provisioning[token];
  if (!item) return true;
  if (item.doneAt) return false;
  delete db.provisioning[token];
  scheduleSave("d|provisioning");
  return true;
}

export function getProvision(token: string) {
  return T().provisioning[token] ?? null;
}

export function touchProvision(token: string, field: "fetchedAt" | "doneAt") {
  const item = T().provisioning[token];
  if (!item) return;
  item[field] = new Date().toISOString();
  scheduleSave("d|provisioning");
}

// ---- advanced commands queued from the site for a router ----------------------

const TRIMMED = "# Shortened: this command ran some time ago.";

export type RouterJob = {
  id: string;
  at: string;
  script: string;
  by: string;
  /** expired: waited too long for an offline router, so it was never sent. */
  status: "queued" | "sent" | "ok" | "failed" | "expired";
  sentAt?: string;
  /** When the router downloaded it, so it really is running it. */
  startedAt?: string;
  /** How many times it was handed over again because the router never downloaded it. */
  tries?: number;
  finishedAt?: string;
  /** Sent by the quick lane: the router asked for it by itself (fastPush.ts). */
  fast?: boolean;
  /** Captured RouterOS output from :execute / :put (Open in browser console). */
  output?: string;
};

export function queueJob(token: string, script: string, by: string): RouterJob {
  const db = T();
  db.jobs ??= {};
  const job: RouterJob = { id: `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), script, by, status: "queued" };
  // A gateway of another brand never runs RouterOS commands, so nothing is queued for it.
  const rows = getState("routers")?.value;
  if (Array.isArray(rows) && rows.some((r) => r && (r as { provisioningToken?: string; vendor?: string }).provisioningToken === token && LOGIN_VENDORS.has((r as { vendor?: string }).vendor ?? ""))) {
    return { ...job, status: "failed", output: "This device is not a MikroTik, so commands cannot be run on it." } as RouterJob;
  }
  db.jobs[token] = [job, ...(db.jobs[token] ?? [])].slice(0, 30);
  scheduleSave("d|jobs");
  return job;
}

export function jobsFor(token: string): RouterJob[] {
  return T().jobs?.[token] ?? [];
}

/** Brands that run the login themselves and ask our RADIUS server: they never check in like a MikroTik. */
export const LOGIN_VENDORS = new Set(["Cloud", "Ruijie", "TP-Link", "Cudy"]);

/** Jobs waiting for the router. They are marked "sent" so they only run once, even if the router asks again. */
/** A command that waited longer than this for an offline router is not run when it comes back. */
export const JOB_EXPIRE_MS = 24 * 60 * 60 * 1000;

/** A command handed over but not downloaded for this long was lost, so it is handed over again. */
const JOB_LOST_MS = 30_000;
const JOB_RETRY_WINDOW_MS = 30 * 60 * 1000;
const JOB_BUSY_MS = 5 * 60 * 1000;

/**
 * Two check-ins of one router can overlap and save to the same file; the later one then replaces the one
 * that carried the command. Those commands go again, but never while the router is still busy with its
 * setup or with another command.
 */
function lostJobs(token: string, now: number): RouterJob[] {
  const list = T().jobs?.[token] ?? [];
  const lost = list.filter((j) => j.status === "sent" && !j.startedAt && (j.tries ?? 0) < 5 && now - Date.parse(j.sentAt ?? j.at) < JOB_RETRY_WINDOW_MS);
  if (!lost.length) return [];
  const ms = (v?: string | null) => (v ? Date.parse(v) || 0 : 0);
  if (list.some((j) => j.status === "sent" && j.startedAt && now - ms(j.startedAt) < JOB_BUSY_MS)) return [];
  const setup = T().provisioning[token];
  if (setup && ms(setup.fetchedAt) > ms(setup.doneAt) && now - ms(setup.fetchedAt) < JOB_BUSY_MS) return [];
  const quietSince = Math.max(ms(setup?.doneAt), ...list.map((j) => Math.max(ms(j.sentAt), ms(j.finishedAt))));
  return now - quietSince >= JOB_LOST_MS ? lost : [];
}

/** The router downloads a command. False when it already did: a command never runs twice. */
export function startJob(job: RouterJob): boolean {
  if (job.startedAt) return false;
  if (job.status === "sent") {
    job.startedAt = new Date().toISOString();
    scheduleSave("d|jobs");
  }
  return true;
}

export function takeQueuedJobs(token: string, now = Date.now()): RouterJob[] {
  // This router asks for its commands one by one, so its big check-in does not carry them too.
  if (usesQuickLane(token, now)) return [];
  const list = T().jobs?.[token] ?? [];
  for (const job of lostJobs(token, now)) {
    job.status = "queued";
    job.tries = (job.tries ?? 0) + 1;
  }
  dropStaleJobs(list, now);
  const nowIso = new Date(now).toISOString();
  const queued = list.filter((j) => j.status === "queued").reverse(); // oldest first
  for (const job of queued) { job.status = "sent"; job.sentAt = nowIso; }
  if (queued.length) scheduleSave("d|jobs");
  return queued;
}

function dropStaleJobs(list: RouterJob[], now: number) {
  const nowIso = new Date(now).toISOString();
  let changed = false;
  // Stale commands (router offline for over a day) and repeats of the same command: only the newest
  // copy runs, so a router coming back after days does not replay a pile of old pushes.
  const seen = new Set<string>();
  for (const job of list) {
    if (job.status !== "queued") continue;
    const old = now - Date.parse(job.at) > JOB_EXPIRE_MS;
    const repeat = seen.has(job.script);
    seen.add(job.script);
    if (old || repeat) {
      job.status = "expired";
      job.finishedAt = nowIso;
      job.output = old ? "Not sent: the router was offline for more than a day. Send it again if it is still needed." : "Not sent: a newer copy of the same command ran instead.";
      changed = true;
    }
  }
  if (changed) scheduleSave("d|jobs");
}

// ---- the quick lane: commands go with the 2-second ping instead of at the end of a full check-in ----

const QUICK_SEEN_MS = 30_000;
const QUICK_LOST_MS = 12_000;
const QUICK_BUSY_MS = 90_000;
const quickSeen = new Map<string, number>();

/** This router's ping said it can run commands by itself. */
export function noteQuickLane(token: string, now = Date.now()) {
  quickSeen.set(token, now);
}
export function usesQuickLane(token: string, now = Date.now()): boolean {
  return now - (quickSeen.get(token) ?? 0) < QUICK_SEEN_MS;
}

/**
 * The next command for a router that asks for one: the oldest, and only when the one before it is done.
 * "busy": it is running one (or its setup), so it should not start anything else now.
 */
export function nextQuickJob(token: string, now = Date.now()): RouterJob | "busy" | null {
  const list = T().jobs?.[token];
  if (!list?.length) return null;
  const ms = (v?: string | null) => (v ? Date.parse(v) || 0 : 0);
  const open = list.filter((j) => j.status === "sent" && !j.finishedAt);
  if (open.some((j) => j.startedAt && now - ms(j.startedAt) < QUICK_BUSY_MS)) return "busy";
  dropStaleJobs(list, now);
  const lost = open.filter((j) => !j.startedAt && (j.tries ?? 0) < 5 && now - ms(j.sentAt ?? j.at) < JOB_RETRY_WINDOW_MS);
  if (!lost.length && !list.some((j) => j.status === "queued")) return null;
  const setup = T().provisioning[token];
  if (setup && ms(setup.fetchedAt) > ms(setup.doneAt) && now - ms(setup.fetchedAt) < JOB_BUSY_MS) return "busy";
  // Just handed over: it is on its way.
  if (lost.some((j) => now - ms(j.sentAt ?? j.at) < (j.fast ? QUICK_LOST_MS : JOB_LOST_MS))) return null;
  const job = [...list].reverse().find((j) => j.status === "queued" || lost.includes(j));
  if (!job) return null;
  if (job.status === "sent") job.tries = (job.tries ?? 0) + 1;
  job.status = "sent";
  job.sentAt = new Date(now).toISOString();
  job.fast = true;
  scheduleSave("d|jobs");
  return job;
}

/** True when a job is waiting for this router (does not mark anything sent). */
export function hasQueuedJobs(token: string): boolean {
  return (T().jobs?.[token] ?? []).some((j) => j.status === "queued");
}

export function jobById(token: string, id: string): RouterJob | null {
  return jobsFor(token).find((j) => j.id === id) ?? null;
}

export function finishJob(token: string, id: string, ok: boolean, output?: string): boolean {
  const job = jobById(token, id);
  if (!job) return false;
  job.status = ok ? "ok" : "failed";
  job.finishedAt = new Date().toISOString();
  // A password sent to the router is not kept once it has run.
  job.script = job.script.replace(/(password|ipsec-secret)="[^"]*"/g, '$1="••••••"');
  // What a finished command said is kept; its text only for the newest few (they are up to 60 KB each).
  if (!job.script.startsWith(TRIMMED)) {
    const done = jobsFor(token).filter((j) => j.finishedAt && j.script.length > 600);
    for (const j of done.slice(3)) j.script = `${TRIMMED}\n${j.script.slice(0, 200)}`;
  }
  if (typeof output === "string" && output.trim()) {
    job.output = output.replace(/\0/g, "").trim().slice(0, 20_000);
  }
  scheduleSave("d|jobs");
  return true;
}

/**
 * Forget check-ins, outages, logs and commands kept for router setup links that no longer belong to any
 * router (deleted test routers). Unfinished setups younger than two weeks are kept. Returns how many went.
 */
export function pruneOrphanRouterRecords(now = Date.now()): number {
  const db = T();
  const routers = db.state.routers?.value;
  const live = new Set((Array.isArray(routers) ? (routers as { provisioningToken?: string }[]) : []).map((r) => r?.provisioningToken).filter(Boolean) as string[]);
  let removed = 0;
  const sweep = (map: Record<string, unknown> | undefined) => {
    if (!map) return;
    for (const token of Object.keys(map)) {
      if (!live.has(token)) {
        delete map[token];
        removed += 1;
      }
    }
  };
  sweep(db.beats);
  sweep(db.outages);
  sweep(db.outageLog);
  sweep(db.jobs);
  sweep(db.routerLogs);
  for (const [token, item] of Object.entries(db.provisioning ?? {})) {
    if (!live.has(token) && now - Date.parse(item.createdAt || "0") > 14 * 86400000) {
      delete db.provisioning[token];
      removed += 1;
    }
  }
  if (removed) scheduleSave();
  return removed;
}

// ---- the router's own log (System → Log), sent with each check-in ------------------

export type RouterLogLine = {
  /** When HotspotPro received it. */
  at: string;
  /** The router's own time stamp, as RouterOS prints it (e.g. "12:04:31" or "dec/01 12:04:31"). */
  time: string;
  /** RouterOS topics, e.g. "hotspot,info,debug". */
  topics: string;
  message: string;
};

// Kept small: all business data is saved as one record, so a long log per router slows every save.
export const ROUTER_LOG_KEEP = 300;

export function addRouterLogs(token: string, lines: Omit<RouterLogLine, "at">[]) {
  if (!lines.length) return;
  const db = T();
  db.routerLogs ??= {};
  const at = new Date().toISOString();
  db.routerLogs[token] = [...(db.routerLogs[token] ?? []), ...lines.map((l) => ({ ...l, at }))].slice(-ROUTER_LOG_KEEP);
  scheduleSave("d|routerLogs", true);
}

export function routerLogsOf(token: string): RouterLogLine[] {
  return T().routerLogs?.[token] ?? [];
}

// ---- payments ledger ---------------------------------------------------------

export function savePayment(payment: PaymentRecord) {
  if (!T().payments[payment.id]) tenantChanges += 1;
  T().payments[payment.id] = payment;
  scheduleSave("d|payments");
}
export function getPayment(id: string) {
  return T().payments[id] ?? null;
}
export function listPayments(limit = 200) {
  return Object.values(T().payments)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}
export function allPayments() {
  return Object.values(T().payments);
}

// ---- SMS outbox ----------------------------------------------------------------

export function addSms(record: SmsRecord) {
  const db = T();
  db.smsLog.unshift(record);
  if (db.smsLog.length > 1000) db.smsLog.length = 1000;
  scheduleSave("d|smsLog");
}
export function listSms(limit = 100) {
  return T().smsLog.slice(0, limit);
}

// ---- RADIUS sessions ---------------------------------------------------------

export function saveSession(session: RadiusSession) {
  const db = T();
  db.radiusSessions[session.id] = session;
  // Keep only the most recent 5000.
  const ids = Object.keys(db.radiusSessions);
  if (ids.length > 5000) {
    ids
      .sort((a, b) => db.radiusSessions[a].updatedAt.localeCompare(db.radiusSessions[b].updatedAt))
      .slice(0, ids.length - 5000)
      .forEach((id) => delete db.radiusSessions[id]);
  }
  scheduleSave("d|radiusSessions", true);
}
export function getSession(id: string) {
  return T().radiusSessions[id] ?? null;
}
export function sessionsFor(username: string) {
  return Object.values(T().radiusSessions).filter((s) => s.username.toLowerCase() === username.toLowerCase());
}
export function allSessions() {
  return Object.values(T().radiusSessions);
}

// ---- voucher on/off history (from the routers' "who is online" reports) -------

const SPELL_KEEP = 400; // per voucher
const SPELL_DAYS = 90;
// When each open spell was last seen, kept in memory so the 2-second pings do not save the database.
const g2 = globalThis as unknown as { __hpSpellSeen?: Map<string, number>; __hpSpellPing?: Map<string, number> };
const spellSeen = (g2.__hpSpellSeen ??= new Map());
const lastPing = (g2.__hpSpellPing ??= new Map());

/**
 * A router said who is online now (`online`: connected, not "away"). Opens a spell for each voucher that
 * just came online on it and closes the spells of vouchers it no longer lists, at the time they were last seen.
 * `fromPing`: the 2-second ping (exact); a full check-in only counts when that router has not pinged lately.
 */
export function noteVoucherPresence(routerIp: string, online: string[], now = Date.now(), fromPing = true) {
  if (!routerIp) return;
  const tenant = currentTenantId() ?? "";
  const pingKey = `${tenant}|${routerIp}`;
  if (fromPing) lastPing.set(pingKey, now);
  else if (now - (lastPing.get(pingKey) ?? 0) < 60_000) return;
  const db = T();
  const spells = (db.voucherSpells ??= {});
  const here = new Set(online.map((u) => u.toLowerCase()));
  let changed = false;
  for (const code of here) {
    const list = (spells[code] ??= []);
    const last = list[list.length - 1];
    const seenKey = `${tenant}|${code}`;
    if (last && last.off === undefined && last.router === routerIp) {
      spellSeen.set(seenKey, now);
      continue;
    }
    if (last && last.off === undefined) last.off = spellSeen.get(seenKey) ?? now; // moved to another router
    list.push({ on: now, router: routerIp });
    if (list.length > SPELL_KEEP) list.splice(0, list.length - SPELL_KEEP);
    spellSeen.set(seenKey, now);
    changed = true;
  }
  for (const [code, list] of Object.entries(spells)) {
    const last = list[list.length - 1];
    if (!last || last.off !== undefined || last.router !== routerIp || here.has(code)) continue;
    last.off = Math.min(now, spellSeen.get(`${tenant}|${code}`) ?? now);
    changed = true;
  }
  if (changed) {
    const cutoff = now - SPELL_DAYS * 86_400_000;
    for (const [code, list] of Object.entries(spells)) {
      const last = list[list.length - 1];
      if (!last || (last.off !== undefined && last.off < cutoff)) delete spells[code];
    }
    scheduleSave("d|voucherSpells");
  }
}

/** Add traffic-report data to the stretch the voucher was online in at `at` (the open one, or the one just closed). */
export function addSpellBytes(code: string, bytes: number, at = Date.now()) {
  if (!(bytes > 0)) return;
  const list = T().voucherSpells?.[code.toLowerCase()];
  if (!list?.length) return;
  for (let i = list.length - 1; i >= 0 && i >= list.length - 3; i -= 1) {
    const sp = list[i];
    if (sp.on - 60_000 <= at && (sp.off === undefined || at <= sp.off + 2 * 60_000)) {
      sp.bytes = (sp.bytes ?? 0) + bytes;
      scheduleSave("d|voucherSpells", true);
      return;
    }
  }
}

/** How many different vouchers were online on a router in each hour from `since` to now (from the on/off stretches). */
/** `onlyCodes` (lower-case voucher codes): count just those, e.g. one agent's own vouchers. */
export function routerOnlineByHour(routerIp: string, since: number, now = Date.now(), onlyCodes?: Set<string>): { hour: number; users: number }[] {
  const HOUR = 3_600_000;
  const start = Math.floor(since / HOUR) * HOUR;
  const hours: { hour: number; codes: Set<string> }[] = [];
  for (let h = start; h <= now; h += HOUR) hours.push({ hour: h, codes: new Set() });
  const tenant = currentTenantId() ?? "";
  for (const [code, list] of Object.entries(T().voucherSpells ?? {})) {
    if (onlyCodes && !onlyCodes.has(code.toLowerCase())) continue;
    for (const sp of list) {
      if (sp.router !== routerIp) continue;
      const end = sp.off ?? spellSeen.get(`${tenant}|${code}`) ?? now;
      if (end < start) continue;
      for (const h of hours) if (sp.on < h.hour + HOUR && end >= h.hour) h.codes.add(code);
    }
  }
  return hours.map((h) => ({ hour: h.hour, users: h.codes.size }));
}

/** Data each voucher used, from its on/off stretches (traffic reports). */
export function voucherSpellBytes(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [code, list] of Object.entries(T().voucherSpells ?? {})) {
    const n = list.reduce((sum, sp) => sum + (sp.bytes ?? 0), 0);
    if (n > 0) out[code] = n;
  }
  return out;
}

/** A voucher's on/off history; an open spell ends at its last sighting (`seen`). */
export function voucherSpellsFor(code: string): (VoucherSpell & { seen?: number })[] {
  const key = code.toLowerCase();
  const tenant = currentTenantId() ?? "";
  return (T().voucherSpells?.[key] ?? []).map((sp) => (sp.off === undefined ? { ...sp, seen: spellSeen.get(`${tenant}|${key}`) ?? sp.on } : { ...sp }));
}

/** Every voucher's, by code in small letters. */
export function allVoucherSpells(): Record<string, (VoucherSpell & { seen?: number })[]> {
  return Object.fromEntries(Object.keys(T().voucherSpells ?? {}).map((code) => [code, voucherSpellsFor(code)]));
}

// ---- per-router data usage ----------------------------------------------------

export const nasKeyOf = (source: string, identifier?: string) => `${source}|${identifier ?? ""}`;
const USAGE_KEEP_DAYS = 400;

export function hourKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 13);
}

export function noteNas(key: string, info: NasInfo) {
  const db = T();
  db.nas[key] = { ...db.nas[key], ...info };
  scheduleSave("d|nas");
}

export function addUsage(key: string, atMs: number, down: number, up: number, starts = 0) {
  if (down <= 0 && up <= 0 && starts <= 0) return;
  const db = T();
  const perHour = (db.usage[key] ??= {});
  const hour = hourKey(atMs);
  let bucket = perHour[hour];
  if (!bucket) {
    bucket = perHour[hour] = { down: 0, up: 0, starts: 0 };
    const cutoff = hourKey(Date.now() - USAGE_KEEP_DAYS * 86400000);
    for (const old of Object.keys(perHour)) if (old < cutoff) delete perHour[old];
  }
  bucket.down += Math.max(0, down);
  bucket.up += Math.max(0, up);
  bucket.starts += starts;
  scheduleSave("d|usage", true);
}

/** Router check-in is ~10–15s; three missed beats ≈ lost contact. */
export const SILENT_MS = 45_000;

export function recordBeat(token: string) {
  const db = T();
  const now = new Date().toISOString();
  const previous = db.beats[token];
  if (previous && Date.parse(now) - Date.parse(previous) > SILENT_MS) {
    db.outages[token] = { from: previous, to: now };
    scheduleSave("d|outages");
    scheduleSave("d|outageLog");
    db.outageLog ??= {};
    const keepFrom = Date.parse(now) - OUTAGE_LOG_MS;
    db.outageLog[token] = [...(db.outageLog[token] ?? []), { from: previous, to: now }]
      .filter((o) => Date.parse(o.to) >= keepFrom)
      .slice(-500);
  }
  db.beats[token] = now;
  scheduleSave("d|beats", true);
}
/** How far back the on/off history goes. */
export const OUTAGE_LOG_MS = 8 * 86400000;

/** Off periods (router silent > SILENT_MS) for this router over the last 8 days, oldest first. */
export function outageLogOf(token: string): { from: string; to: string }[] {
  return T().outageLog?.[token] ?? [];
}

export function outageOf(token: string) {
  return T().outages[token] ?? null;
}
export function beatOf(token: string): string | null {
  return T().beats[token] ?? null;
}

export function usageSnapshot() {
  const db = T();
  return { usage: db.usage, nas: db.nas, nasLinks: db.nasLinks };
}

export function linkNas(key: string, routerIp: string | null) {
  const db = T();
  if (routerIp) db.nasLinks[key] = routerIp;
  else delete db.nasLinks[key];
  scheduleSave("d|nasLinks");
}

/** Remove every sample (test) record made for one router. */
export function removeSimulated(routerIp: string) {
  const db = T();
  for (const [key, info] of Object.entries(db.nas)) {
    if (info.simulatedFor !== routerIp) continue;
    delete db.nas[key];
    delete db.usage[key];
  }
  for (const [id, s] of Object.entries(db.radiusSessions)) {
    if (s.simulated && s.nasIdentifier === routerIp) delete db.radiusSessions[id];
  }
  scheduleSave();
}

// ---- remote WinBox ports ---------------------------------------------------------

export const WINBOX_FIRST_PORT = 20001;
export const WINBOX_LAST_PORT = 29999;

/** The router's own port. The first router keeps 8291, WinBox's usual one. Ports of deleted routers are given out again. */
export function winboxPortOf(token: string): number | null {
  const { db } = holder();
  const ports = (db.platform.winboxPorts ??= {});
  if (ports[token]) return ports[token];
  let used = new Set(Object.values(ports));
  let port = used.has(8291) ? WINBOX_FIRST_PORT : 8291;
  while (used.has(port) && port <= WINBOX_LAST_PORT) port += 1;
  if (port > WINBOX_LAST_PORT) {
    for (const old of Object.keys(ports)) if (!tenantOfToken(old)) delete ports[old];
    used = new Set(Object.values(ports));
    for (port = WINBOX_FIRST_PORT; used.has(port); port += 1);
    if (port > WINBOX_LAST_PORT) return null;
  }
  ports[token] = port;
  scheduleSave();
  return port;
}

// ---- generated secrets (RADIUS shared secret, webhook secret) -------------------

export function secretFor(name: string, make: () => string) {
  const { db } = holder();
  if (!db.secrets[name]) {
    db.secrets[name] = make();
    scheduleSave();
  }
  return db.secrets[name];
}

// ---- finding which business something belongs to (for public/router/webhook requests) ----

type RouterRow = { provisioningToken?: string };
/** Goes up whenever a router, setup link or payment may have been added, so "nobody has it" is never believed too long. */
let tenantChanges = 0;

// Voucher code -> businesses that issued it. RADIUS looks this up on every login, so it stays in memory
// and is updated whenever a business saves its voucher list. Rebuilt from the file on first use.
type VoucherIndex = { byCode: Map<string, string[]>; byTenant: Map<string, string[]> };
let voucherIndex: VoucherIndex | null = null;

function voucherCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const codes: string[] = [];
  for (const row of value) {
    const code = row && typeof row === "object" && typeof (row as { code?: unknown }).code === "string"
      ? (row as { code: string }).code.trim().toLowerCase()
      : "";
    if (code) codes.push(code);
  }
  return codes;
}

function rebuildVoucherIndex() {
  const index: VoucherIndex = { byCode: new Map(), byTenant: new Map() };
  const { db } = holder();
  for (const [tenantId, data] of Object.entries(db.data)) {
    if (!db.tenants[tenantId]) continue;
    const codes = voucherCodes(data.state.vouchers?.value);
    index.byTenant.set(tenantId, codes);
    for (const code of codes) {
      const list = index.byCode.get(code);
      if (list) { if (!list.includes(tenantId)) list.push(tenantId); }
      else index.byCode.set(code, [tenantId]);
    }
  }
  voucherIndex = index;
}

function reindexTenantVouchers(tenantId: string, value: unknown) {
  if (!voucherIndex) return;
  for (const code of voucherIndex.byTenant.get(tenantId) ?? []) {
    const next = (voucherIndex.byCode.get(code) ?? []).filter((id) => id !== tenantId);
    if (next.length) voucherIndex.byCode.set(code, next);
    else voucherIndex.byCode.delete(code);
  }
  const codes = voucherCodes(value);
  voucherIndex.byTenant.set(tenantId, codes);
  for (const code of codes) {
    const list = voucherIndex.byCode.get(code);
    if (list) { if (!list.includes(tenantId)) list.push(tenantId); }
    else voucherIndex.byCode.set(code, [tenantId]);
  }
}

/** Businesses that issued this voucher code. Empty when nobody has it. */
export function tenantsForVoucher(code: string): string[] {
  const wanted = code.trim().toLowerCase();
  if (!wanted) return [];
  if (!voucherIndex) rebuildVoucherIndex();
  return voucherIndex?.byCode.get(wanted) ?? [];
}

// Every router asks "anything new?" every 2 seconds, so who a token or payment belongs to is remembered (and
// checked: a router can be deleted). A token nobody has is looked for again at most every 10 seconds.
const owners = new Map<string, string>();
const nobody = new Map<string, number>();
function ownerOf(key: string, has: (data: TenantDb) => boolean): string | null {
  const { db } = holder();
  const known = owners.get(key);
  if (known && db.tenants[known] && db.data[known] && has(db.data[known])) return known;
  if (known) owners.delete(key);
  if (Date.now() - (nobody.get(key) ?? 0) < 10_000 && nobody.get(key + "|n") === tenantChanges) return null;
  for (const [id, data] of Object.entries(db.data)) {
    if (!db.tenants[id] || !has(data)) continue;
    if (owners.size > 200_000) owners.clear();
    owners.set(key, id);
    return id;
  }
  if (nobody.size > 20_000) nobody.clear();
  nobody.set(key, Date.now());
  nobody.set(key + "|n", tenantChanges);
  return null;
}

/** The business a router's setup token belongs to. */
export function tenantOfToken(token: string): string | null {
  if (!token) return null;
  return ownerOf(`r|${token}`, (data) => {
    if (data.provisioning[token]) return true;
    const routers = data.state.routers?.value;
    return Array.isArray(routers) && (routers as RouterRow[]).some((r) => r && r.provisioningToken === token);
  });
}

/** The business a payment reference belongs to. */
export function tenantOfPayment(reference: string): string | null {
  if (!reference) return null;
  return ownerOf(`p|${reference}`, (data) => !!data.payments[reference]);
}

/** Plain counts for the super admin (no tenant context needed). */
export function tenantData(id: string): TenantDb | null {
  return holder().db.data[id] ?? null;
}

/** True when the business in the current request is on the Pro plan (set by the super admin). */
export function currentPoweredByOverride(): { show: boolean; name: string } | null {
  const id = currentTenantId();
  return (id && getTenant(id)?.poweredByOverride) || null;
}

export function currentTenantIsPro(): boolean {
  const id = currentTenantId();
  const tenant = id ? getTenant(id) : null;
  // Pro, or it bought its own "Powered by" (pricing.ts).
  return tenant?.plan === "Pro" || !!tenant?.extras?.brand;
}
