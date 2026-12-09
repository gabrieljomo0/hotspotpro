// The public website settings the super admin controls (Super admin → Website): which landing page
// menu items show, extra menu items for pages still to come, the pricing shown, and whether
// businesses are charged for their subscription at all (off = free for everyone).

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type SiteSettings } from "./store";

/** The landing page's built-in menu items, in order. */
export const NAV_ITEMS = [
  { key: "home", label: "Home" },
  { key: "features", label: "Features" },
  { key: "about", label: "About Us" },
  { key: "pricing", label: "Pricing" },
  { key: "schoolghana", label: "Learn" },
  { key: "contact", label: "Contact" },
  { key: "subscribe", label: "Subscribe" },
  { key: "team", label: "Team & Support (footer link and page)" },
] as const;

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

const DEFAULT_PRICING = { freeMonths: 1, feePercent: 3 };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function current(): SiteSettings {
  return platformSettings().site ?? {};
}

export function siteView() {
  const site = current();
  const charging = platformSettings().charging;
  return {
    nav: Object.fromEntries(NAV_ITEMS.map((n) => [n.key, site.nav?.[n.key] !== false])) as Record<string, boolean>,
    navItems: NAV_ITEMS,
    customNav: site.customNav ?? [],
    teams: teamsOf(site),
    support: site.support ?? {},
    topics: site.subscribeTopics ?? DEFAULT_TOPICS,
    pricing: { ...DEFAULT_PRICING, ...(site.pricing ?? {}) },
    charging: !!charging?.on,
    chargingSince: charging?.since ?? null,
  };
}

/** What the public landing page needs (hidden extra links left out). */
export function publicSite() {
  const v = siteView();
  return {
    nav: v.nav,
    customNav: v.customNav.filter((c) => c.show).map(({ id, label, url, comingSoon }) => ({ id, label, url, comingSoon })),
    pricing: v.pricing,
    charging: v.charging,
    teams: v.nav.team ? v.teams.filter((t) => t.members.length > 0) : [],
    support: v.nav.team ? v.support : {},
    topics: v.nav.subscribe ? v.topics : [],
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

export function saveSite(input: { nav?: unknown; customNav?: unknown; pricing?: unknown; teams?: unknown; support?: unknown; topics?: unknown }) {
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
    const feePercent = Number(raw.feePercent);
    if (!Number.isFinite(freeMonths) || freeMonths < 0 || freeMonths > 24) return { error: "Free months must be between 0 and 24." };
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 50) return { error: "The fee must be between 0% and 50%." };
    next.pricing = { freeMonths: Math.round(freeMonths), feePercent: Math.round(feePercent * 10) / 10 };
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
        const photoUrl = webOrEmpty(text(row.photoUrl, 500));
        if (photoUrl === null) return { error: `${name}: the photo must be a web address (https://…).` };
        members.push({ id: newId("tm", row.id), name, role: text(row.role, 80), photoUrl: photoUrl || undefined, bio: text(row.bio, 400) || undefined });
      }
      teams.push({ id: newId("tg", teamRow.id), name: teamName, members });
    }
    next.teams = teams;
    delete next.team;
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
