// The public website settings the super admin controls (Super admin → Website): which landing page
// menu items show, extra menu items for pages still to come, the pricing shown, and whether
// businesses are charged for their subscription at all (off = free for everyone).

import { pricing } from "./pricing";
import { publicBuilders } from "./builders";
import { siteBlockPlan } from "./siteBlock";
import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type PlanPrices, type PlanSubscription, type PlanType, type SiteSettings, type TeamMemberRecord } from "./store";

/** The landing page's built-in menu items, in order. */
export const NAV_ITEMS = [
  { key: "home", label: "Home" },
  { key: "features", label: "Features" },
  { key: "about", label: "About Us" },
  { key: "pricing", label: "Pricing" },
  { key: "schoolghana", label: "Learn" },
  { key: "contact", label: "Contact" },
  { key: "shop", label: "Shop" },
  { key: "plan", label: "Hotspot Plan" },
  { key: "installers", label: "Certified Installers" },
  { key: "team", label: "Team & Support (footer link and page)" },
] as const;

/** Every part of the landing page, from top to bottom, with the switch that shows or hides it (Super admin → Landing page). */
export const LANDING_PARTS: { key: string; label: string; about: string; group: "part" | "page" | "small" }[] = [
  { key: "home", label: "Top of the page", about: "The headline, the photo and the Start free button", group: "part" },
  { key: "campus", label: "Universities and colleges", about: "Bring a whole campus online", group: "part" },
  { key: "about", label: "About us", about: "The three photos: schools, towns, markets", group: "part" },
  { key: "features", label: "Features", about: "What you get", group: "part" },
  { key: "pricing", label: "Pricing", about: "What HotspotPro costs", group: "part" },
  { key: "devices", label: "Supported devices", about: "MikroTik, Ruijie, UniFi and the others", group: "part" },
  { key: "plan", label: "Hotspot Plan", about: "Ready setups, Build my own setup and its page", group: "part" },
  { key: "isp", label: "ISP subscription", about: "Pay your Starlink with MoMo", group: "part" },
  { key: "shop", label: "Shop", about: "Networking gadgets, the shop page and the cart", group: "part" },
  { key: "faq", label: "Questions (FAQ)", about: "Questions and answers", group: "part" },
  { key: "contact", label: "Contact", about: "Ready to start? and Talk to us", group: "part" },
  { key: "builders", label: "Our team", about: "The people who build the system, at the bottom", group: "part" },
  { key: "schoolghana", label: "Learn", about: "Link to the courses page", group: "page" },
  { key: "installers", label: "Certified installers", about: "Find an installer near you, the list and applications", group: "part" },
  { key: "reviews", label: "Device ratings", about: "Stars and reviews installers gave the equipment they use", group: "part" },
  { key: "team", label: "Team & support", about: "Link at the bottom and its page", group: "page" },
  { key: "announcements", label: "Announcements", about: "Your notices for the website", group: "small" },
  { key: "free", label: "Free for now label", about: "Shows only while nobody is charged", group: "small" },
  { key: "contacts", label: "WhatsApp, phone and email", about: "Your contacts at the bottom, and Talk to us", group: "small" },
  { key: "install", label: "Install the app card", about: "At the bottom of the page", group: "small" },
];

/** Menu items that stay hidden until the super admin switches them on. */
const OFF_BY_DEFAULT = new Set<string>(["plan"]);
/**
 * Parts kept in site.sections: shown until switched off there. Some of them have an old value in site.nav from before
 * they had a switch; that one is not read, so nothing disappears by itself.
 */
const SECTION_KEYS = ["home", "features", "about", "pricing", "contact", "faq", "devices", "campus", "builders", "announcements", "free", "contacts", "install", "reviews"];

/** Example prices (GH₵) for the Hotspot Plan estimator; the super admin replaces them. */
export const DEFAULT_PLAN_PRICES: PlanPrices = {
  router: 1500, accessPoint: 900, poeSwitch: 600, apsPerSwitch: 8,
  cablePerMeter: 6, cableMetersPerAp: 30, installPerAp: 150, setupFee: 500, validDays: 14,
  apReachMeters: 50, maxCableMeters: 100, p2pLink: 0,
  outdoorAccessPoint: 0, starlinkMini: 0, starlinkStandard: 0, starlinkMiniMaxUsers: 40, powerBackup: 0,
  polePerAp: 0, transport: 0,
  outdoorReachMeters: 300, poe: 0, patchCable: 0, patchPerAp: 3, p2mpDevice: 0, sectorDevice: 0, omniDevice: 0,
};
export const DEFAULT_PLAN_SUBS: PlanSubscription[] = [
  { id: "sub_770", name: "Starlink monthly subscription (GH₵ 770)", price: 770 },
  { id: "sub_500", name: "Starlink monthly subscription (GH₵ 500)", price: 500 },
];
export const DEFAULT_PLAN_TYPES: PlanType[] = [
  { id: "pt_shop", name: "Shop or café", description: "One room or a small space, a few customers at a time.", usersPerAp: 25, defaultUsers: 20 },
  { id: "pt_hostel", name: "Hostel or apartments", description: "Several rooms or floors, people online most of the day.", usersPerAp: 15, defaultUsers: 60 },
  { id: "pt_school", name: "School or campus", description: "Classrooms, offices and open spaces.", usersPerAp: 30, defaultUsers: 200 },
  { id: "pt_estate", name: "Estate or community", description: "Many houses or a whole area, outdoor access points.", usersPerAp: 20, defaultUsers: 150 },
  { id: "pt_event", name: "Event or church", description: "Many people in one big space for a few hours.", usersPerAp: 40, defaultUsers: 300 },
  { id: "pt_home", name: "Home", description: "Your own house and family.", usersPerAp: 15, defaultUsers: 8 },
];

export const DEFAULT_FAQ = [
  { id: "fq_router", q: "Which router do I need?", a: "A MikroTik router runs your hotspot. Access points from other brands (Ruijie, UniFi, TP-Link Omada, Cudy, Grandstream) work when plugged in behind the MikroTik." },
  { id: "fq_pay", q: "How do my customers pay?", a: "They pick a package on your WiFi login page and pay with Mobile Money or card, or type a voucher code you sold them. They are connected straight away." },
  { id: "fq_cost", q: "What does HotspotPro cost?", a: "See the Pricing section. You can start without a card." },
  { id: "fq_setup", q: "Can someone set it up for me?", a: "Yes. Our certified installers can set up your router and access points. Find one near you on the Certified Installers page." },
];

const DEFAULT_TOPICS = [
  { id: "tp_courses", label: "New courses and classes" },
  { id: "tp_updates", label: "HotspotPro updates" },
  { id: "tp_offers", label: "Offers and discounts" },
];

/** Teams, reading the old single team list as one team. */
function teamsOf(site: SiteSettings) {
  if (site.teams) return site.teams;
  return site.team?.length ? [{ id: "tg_default", name: "Our team", members: site.team }] : [];
}

const DEFAULT_PRICING = { freeMonths: 1 };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function current(): SiteSettings {
  const settings = platformSettings();
  // One time, when the HotspotPro Shop and the setup estimate launched: switch both on in the landing
  // menu (the owner asked for them on). After this the super admin's own choice under Landing page stands.
  // The same, once, for the certified installers when they got their place on the landing page.
  if (!settings.shopLaunched || !settings.installersLaunched) {
    const site = settings.site ?? {};
    const next = { ...site, nav: { ...(site.nav ?? {}), ...(settings.shopLaunched ? {} : { shop: true, plan: true }), installers: true } };
    setPlatformSettings({ site: next, shopLaunched: true, installersLaunched: true });
    return next;
  }
  return settings.site ?? {};
}

/** True until the super admin has put in prices of their own for the Hotspot Plan. */
export function examplePlanPrices(): boolean {
  const saved = platformSettings().site?.planPrices;
  return !saved || (Object.keys(DEFAULT_PLAN_PRICES) as (keyof PlanPrices)[]).every((k) => (saved[k] ?? DEFAULT_PLAN_PRICES[k]) === DEFAULT_PLAN_PRICES[k]);
}

export function siteView() {
  const site = current();
  const charging = platformSettings().charging;
  return {
    nav: Object.fromEntries([
      ...NAV_ITEMS.map((n) => [n.key, site.nav?.[n.key] ?? !OFF_BY_DEFAULT.has(n.key)]),
      ...SECTION_KEYS.map((k) => [k, site.sections?.[k] ?? true]),
    ]) as Record<string, boolean>,
    shopUrl: site.shopUrl ?? "",
    planPrices: { ...DEFAULT_PLAN_PRICES, ...(site.planPrices ?? {}) },
    planTypes: site.planTypes ?? DEFAULT_PLAN_TYPES,
    planSubs: site.planSubs ?? DEFAULT_PLAN_SUBS,
    parts: LANDING_PARTS,
    customNav: site.customNav ?? [],
    teams: teamsOf(site),
    support: site.support ?? {},
    topics: site.subscribeTopics ?? DEFAULT_TOPICS,
    examplePrices: examplePlanPrices(),
    // The first answers point at pages: an answer about a page that is switched off is left out.
    faq: site.faq ?? DEFAULT_FAQ.filter((f) => f.id !== "fq_setup" || (site.nav?.installers ?? !OFF_BY_DEFAULT.has("installers"))),
    pricing: {
      freeMonths: site.pricing?.freeMonths ?? DEFAULT_PRICING.freeMonths,
      // The ways to pay that are switched on (Super admin → Receive payments). Null = not shown to anybody.
      percent: pricing().percentOn ? pricing().percentRate : null,
      monthlyFee: pricing().flatOn ? pricing().flatPrice : null,
    },
    charging: !!charging?.on,
    chargingSince: charging?.since ?? null,
    siteBlock: siteBlockPlan(),
  };
}

/** An uploaded picture: a small JPEG/PNG/WebP kept as a data URL. */
export const DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_DATA_IMAGE = 400_000;

/** Uploaded photos are not sent inline: they get a short address that serves the picture. */
function photoAddress(m: TeamMemberRecord) {
  if (m.photoUrl && DATA_IMAGE.test(m.photoUrl)) return `/api/site-image?team=${encodeURIComponent(m.id)}&v=${m.photoUrl.length}`;
  return m.photoUrl;
}
type TeamView = ReturnType<typeof teamsOf>[number];
function shareTeams(teams: TeamView[], where: "onSite" | "onDashboards") {
  return teams
    .filter((t) => t[where] !== false && t.members.length > 0)
    .map(({ id, name, members }) => ({ id, name, members: members.map((m) => ({ ...m, photoUrl: photoAddress(m) })) }));
}

/** The uploaded photo of one team member (for /api/site-image), or null. */
export function teamPhoto(memberId: string): string | null {
  for (const t of teamsOf(current())) {
    const m = t.members.find((x) => x.id === memberId);
    if (m?.photoUrl && DATA_IMAGE.test(m.photoUrl)) return m.photoUrl;
  }
  return null;
}

/** The support team and contacts for business dashboards (Help & Support page). */
export function dashboardSupport() {
  const v = siteView();
  return { teams: shareTeams(v.teams, "onDashboards"), support: v.support };
}

/** What the public landing page needs (hidden extra links left out). */
export function publicSite() {
  const v = siteView();
  return {
    nav: v.nav,
    customNav: v.customNav.filter((c) => c.show).map(({ id, label, url, comingSoon }) => ({ id, label, url, comingSoon })),
    pricing: v.pricing,
    charging: v.charging,
    teams: v.nav.team ? shareTeams(v.teams, "onSite") : [],
    support: v.nav.team ? v.support : {},
    builders: v.nav.builders ? publicBuilders() : [],
    topics: v.nav.subscribe ? v.topics : [],
    shopUrl: v.nav.shop ? v.shopUrl : "",
    faq: v.nav.faq ? v.faq : [],
    plan: v.nav.plan ? { prices: v.planPrices, types: v.planTypes } : null,
  };
}

function safeLink(raw: string): string | null {
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  if (raw.startsWith("#")) return raw;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Show or hide one part of the landing page (the ISP section has its own settings: see the route). */
export function showPart(key: string, on: boolean) {
  const site = current();
  if (SECTION_KEYS.includes(key)) setPlatformSettings({ site: { ...site, sections: { ...(site.sections ?? {}), [key]: on } } });
  else if (NAV_ITEMS.some((n) => n.key === key)) setPlatformSettings({ site: { ...site, nav: { ...(site.nav ?? {}), [key]: on } } });
  else return { error: "Unknown part of the page." };
  return { ok: true as const };
}

/** Save the menu and pricing. Returns an error message or the new settings. */
function webOrEmpty(raw: string): string | null {
  if (!raw) return "";
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const newId = (prefix: string, raw: unknown) =>
  typeof raw === "string" && new RegExp(`^${prefix}_[a-z0-9_]{3,}$`).test(raw) ? raw : `${prefix}_${crypto.randomBytes(4).toString("hex")}`;

export function saveSite(input: { nav?: unknown; customNav?: unknown; pricing?: unknown; teams?: unknown; support?: unknown; topics?: unknown; shopUrl?: unknown; planPrices?: unknown; planTypes?: unknown; planSubs?: unknown; faq?: unknown }) {
  const next: SiteSettings = { ...current() };
  if (input.nav && typeof input.nav === "object") {
    const raw = input.nav as Record<string, unknown>;
    next.nav = Object.fromEntries(NAV_ITEMS.map((n) => [n.key, raw[n.key] !== false]));
  }
  if (input.customNav !== undefined) {
    if (!Array.isArray(input.customNav)) return { error: "Menu links must be a list." };
    const out: NonNullable<SiteSettings["customNav"]> = [];
    for (const [i, rowIn] of input.customNav.slice(0, 12).entries()) {
      const row = (rowIn ?? {}) as Record<string, unknown>;
      const label = text(row.label, 30);
      if (!label) return { error: `Menu link ${i + 1} needs a name.` };
      const url = safeLink(text(row.url, 300));
      if (url === null) return { error: `Menu link "${label}": the address must be a page on this site (/…) or a web address (https://…).` };
      const comingSoon = row.comingSoon === true || !url;
      out.push({
        id: typeof row.id === "string" && /^nv_[a-f0-9]{6,}$/.test(row.id) ? row.id : `nv_${crypto.randomBytes(4).toString("hex")}`,
        label, url, show: row.show !== false, comingSoon,
      });
    }
    next.customNav = out;
  }
  if (input.pricing && typeof input.pricing === "object") {
    const raw = input.pricing as Record<string, unknown>;
    const freeMonths = Number(raw.freeMonths);
    if (!Number.isFinite(freeMonths) || freeMonths < 0 || freeMonths > 24) return { error: "Free months must be between 0 and 24." };
    next.pricing = { freeMonths: Math.round(freeMonths) };
  }
  if (input.teams !== undefined) {
    if (!Array.isArray(input.teams)) return { error: "Teams must be a list." };
    const teams: NonNullable<SiteSettings["teams"]> = [];
    for (const [ti, teamIn] of input.teams.slice(0, 20).entries()) {
      const teamRow = (teamIn ?? {}) as Record<string, unknown>;
      const teamName = text(teamRow.name, 60);
      if (!teamName) return { error: `Team ${ti + 1} needs a name, e.g. Support team.` };
      const members: NonNullable<SiteSettings["team"]> = [];
      for (const [i, rowIn] of (Array.isArray(teamRow.members) ? teamRow.members : []).slice(0, 40).entries()) {
        const row = (rowIn ?? {}) as Record<string, unknown>;
        const name = text(row.name, 80);
        if (!name) return { error: `${teamName}: person ${i + 1} needs a name.` };
        const id = newId("tm", row.id);
        const rawPhoto = typeof row.photoUrl === "string" ? row.photoUrl.trim() : "";
        let photoUrl: string | null;
        if (rawPhoto.startsWith("data:")) {
          if (!DATA_IMAGE.test(rawPhoto)) return { error: `${name}: that photo could not be read. Upload a JPG or PNG.` };
          if (rawPhoto.length > MAX_DATA_IMAGE) return { error: `${name}: the photo is too big. Try a smaller picture.` };
          photoUrl = rawPhoto;
        } else if (rawPhoto.startsWith("/api/site-image?")) {
          // The address handed out for an uploaded photo: keep the photo that is saved.
          photoUrl = teamPhoto(typeof row.id === "string" ? row.id : "") ?? "";
        } else {
          photoUrl = webOrEmpty(rawPhoto.slice(0, 500));
          if (photoUrl === null) return { error: `${name}: the photo must be an uploaded picture or a web address (https://…).` };
        }
        const email = text(row.email, 120);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: `${name}: the email address doesn't look right.` };
        members.push({
          id, name, role: text(row.role, 80), photoUrl: photoUrl || undefined, bio: text(row.bio, 600) || undefined,
          phone: text(row.phone, 30) || undefined, email: email || undefined, whatsapp: text(row.whatsapp, 30) || undefined,
        });
      }
      teams.push({ id: newId("tg", teamRow.id), name: teamName, members, onSite: teamRow.onSite !== false, onDashboards: teamRow.onDashboards !== false });
    }
    next.teams = teams;
    delete next.team;
  }
  if (input.faq !== undefined) {
    if (!Array.isArray(input.faq)) return { error: "The FAQ must be a list." };
    const faq: NonNullable<SiteSettings["faq"]> = [];
    for (const [i, rowIn] of input.faq.slice(0, 40).entries()) {
      const row = (rowIn ?? {}) as Record<string, unknown>;
      const q = text(row.q, 200);
      const a = text(row.a, 2000);
      if (!q && !a) continue;
      if (!q || !a) return { error: `FAQ ${i + 1} needs both a question and an answer.` };
      faq.push({ id: newId("fq", row.id), q, a });
    }
    next.faq = faq;
  }
  if (input.shopUrl !== undefined) {
    const url = safeLink(text(input.shopUrl, 300));
    if (url === null) return { error: "The shop address must be a web address (https://…) or a page on this site (/shop)." };
    next.shopUrl = url;
  }
  if (input.planPrices && typeof input.planPrices === "object") {
    const raw = input.planPrices as Record<string, unknown>;
    const out = { ...DEFAULT_PLAN_PRICES };
    for (const key of Object.keys(DEFAULT_PLAN_PRICES) as (keyof PlanPrices)[]) {
      // A key the page did not send keeps its current value (older pages don't know the newest prices).
      const n = raw[key] === undefined ? (current().planPrices?.[key] ?? DEFAULT_PLAN_PRICES[key]) : Number(raw[key]);
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return { error: "Each plan price must be a number from 0 up." };
      out[key] = Math.round(n * 100) / 100;
    }
    if (out.apsPerSwitch < 1) return { error: "Access points per switch must be at least 1." };
    if (out.apReachMeters < 5) return { error: "One access point must reach at least 5 metres." };
    if (out.maxCableMeters < 10) return { error: "The longest cable run must be at least 10 metres." };
    if (out.validDays < 1) return { error: "An invoice must be valid for at least 1 day." };
    if (out.outdoorReachMeters < 10) return { error: "One outdoor access point must cover at least 10 metres." };
    if (out.patchPerAp > 20) return { error: "Short cables per access point: at most 20." };
    next.planPrices = out;
  }
  if (input.planSubs !== undefined) {
    if (!Array.isArray(input.planSubs)) return { error: "Subscriptions must be a list." };
    const subs: PlanSubscription[] = [];
    for (const rowIn of input.planSubs.slice(0, 10)) {
      const row = (rowIn ?? {}) as Record<string, unknown>;
      const name = text(row.name, 80);
      const price = Math.round(Number(row.price) * 100) / 100;
      if (!name) continue;
      if (!(price > 0 && price <= 1_000_000)) return { error: `${name}: enter the monthly price.` };
      subs.push({ id: newId("sub", row.id), name, price });
    }
    next.planSubs = subs;
  }
  if (input.planTypes !== undefined) {
    if (!Array.isArray(input.planTypes)) return { error: "Hotspot types must be a list." };
    const types: PlanType[] = [];
    for (const [i, rowIn] of input.planTypes.slice(0, 20).entries()) {
      const row = (rowIn ?? {}) as Record<string, unknown>;
      const name = text(row.name, 60);
      if (!name) return { error: `Hotspot type ${i + 1} needs a name.` };
      const usersPerAp = Math.round(Number(row.usersPerAp));
      const defaultUsers = Math.round(Number(row.defaultUsers));
      if (!(usersPerAp >= 1 && usersPerAp <= 500)) return { error: `${name}: users per access point must be between 1 and 500.` };
      if (!(defaultUsers >= 1 && defaultUsers <= 100000)) return { error: `${name}: the usual number of users must be at least 1.` };
      types.push({ id: newId("pt", row.id), name, description: text(row.description, 200), usersPerAp, defaultUsers });
    }
    if (types.length === 0) return { error: "Keep at least one hotspot type." };
    next.planTypes = types;
  }
  if (input.topics !== undefined) {
    if (!Array.isArray(input.topics)) return { error: "Topics must be a list." };
    const topics: NonNullable<SiteSettings["subscribeTopics"]> = [];
    for (const rowIn of input.topics.slice(0, 20)) {
      const row = (rowIn ?? {}) as Record<string, unknown>;
      const label = text(row.label, 60);
      if (label) topics.push({ id: newId("tp", row.id), label });
    }
    next.subscribeTopics = topics;
  }
  if (input.support && typeof input.support === "object") {
    const raw = input.support as Record<string, unknown>;
    const email = text(raw.email, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "The support email does not look right." };
    next.support = {
      whatsapp: text(raw.whatsapp, 30).replace(/[^0-9+ ]/g, "") || undefined,
      email: email || undefined,
      phone: text(raw.phone, 30).replace(/[^0-9+ ]/g, "") || undefined,
      hours: text(raw.hours, 120) || undefined,
    };
  }
  setPlatformSettings({ site: next });
  return { site: siteView() };
}

/** Switch charging businesses on or off. Switching on starts a fresh free period for unpaid businesses. */
export function setCharging(on: boolean) {
  const before = platformSettings().charging;
  if (!!before?.on === on) return siteView();
  setPlatformSettings({ charging: on ? { on: true, since: Date.now() } : { on: false, since: before?.since } });
  return siteView();
}
