// Announcements: short notices the super admin posts for people visiting the website and/or
// for everyone signed in to a business dashboard ("what's coming up", offers, maintenance).

import crypto from "node:crypto";
import { listTenants, platformSettings, setPlatformSettings, type AnnouncementRecord } from "./store";
import { DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";

export type Audience = "site" | "dashboards" | "portal";
export type AnnouncementInput = {
  title?: unknown; message?: unknown; linkUrl?: unknown; linkLabel?: unknown;
  onSite?: unknown; onDashboards?: unknown; onPortals?: unknown; tenantIds?: unknown; active?: unknown; startsAt?: unknown; endsAt?: unknown;
  kind?: unknown; display?: unknown; dismissible?: unknown; imageUrl?: unknown;
  /** Set by the server when editing: the picture already saved. */
  keepImage?: unknown;
};

const KINDS = ["info", "advert", "alert", "maintenance"] as const;
const DISPLAYS = ["strip", "popup", "corner"] as const;

const MAX = 50;

export function allAnnouncements(): AnnouncementRecord[] {
  return platformSettings().announcements ?? [];
}

/** Is it showing right now (switched on, and inside its dates if it has any)? */
export function isLive(a: AnnouncementRecord, now = Date.now()) {
  if (!a.active) return false;
  if (a.startsAt && Date.parse(a.startsAt) > now) return false;
  if (a.endsAt && Date.parse(a.endsAt) <= now) return false;
  return true;
}

/** Is this business one of those it was sent to (no list: every business)? */
const forBusiness = (a: AnnouncementRecord, tenantId: string | null | undefined) =>
  !a.tenantIds?.length || (!!tenantId && a.tenantIds.includes(tenantId));

/** What one audience sees now, newest first, without the admin-only fields.
 *  Dashboards and captive portals pass the business they belong to. */
export function liveFor(audience: Audience, tenantId?: string | null) {
  return allAnnouncements()
    .filter((a) => isLive(a) && (audience === "site" ? a.onSite : audience === "dashboards" ? a.onDashboards && forBusiness(a, tenantId) : a.onPortals === true && forBusiness(a, tenantId)))
    .slice(0, 5)
    .map(({ id, title, message, linkUrl, linkLabel, updatedAt, kind, display, dismissible, imageUrl, endsAt }) => ({
      id, title, message, linkUrl, linkLabel, updatedAt, endsAt,
      kind: kind ?? "info", display: display ?? "strip", dismissible: dismissible !== false,
      // An uploaded picture is served from its own address so the list stays small.
      imageUrl: imageUrl && DATA_IMAGE.test(imageUrl) ? `/api/site-image?announcement=${encodeURIComponent(id)}&v=${updatedAt}` : imageUrl,
    }));
}

/** The uploaded picture of one announcement (for /api/site-image), or null. */
export function announcementImage(id: string): string | null {
  const a = allAnnouncements().find((x) => x.id === id);
  return a?.imageUrl && DATA_IMAGE.test(a.imageUrl) ? a.imageUrl : null;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function date(v: unknown): string | undefined | null {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) return null;
  return new Date(v).toISOString();
}
/** Only web links (or a path on this site) may be used for the button. */
function link(v: unknown): string | undefined | null {
  const raw = text(v, 500);
  if (!raw) return undefined;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Check and tidy what the form sent. Returns an error message or the clean fields. */
export function clean(input: AnnouncementInput): { error: string } | Omit<AnnouncementRecord, "id" | "createdAt" | "updatedAt" | "by"> {
  const title = text(input.title, 120);
  const message = text(input.message, 600);
  if (!title && !message) return { error: "Write a title or a message." };
  const linkUrl = link(input.linkUrl);
  if (linkUrl === null) return { error: "The button link must be a web address (https://…) or a page on this site (/…)." };
  const startsAt = date(input.startsAt);
  const endsAt = date(input.endsAt);
  if (startsAt === null || endsAt === null) return { error: "One of the dates is not valid." };
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return { error: "The end must be after the start." };
  const onSite = input.onSite === true;
  const onDashboards = input.onDashboards === true;
  const onPortals = input.onPortals === true;
  if (!onSite && !onDashboards && !onPortals) return { error: "Choose who should see it: the landing page, business dashboards or captive portals." };
  const known = new Set(listTenants().map((t) => t.id));
  const tenantIds = Array.isArray(input.tenantIds) ? [...new Set(input.tenantIds.filter((x): x is string => typeof x === "string" && known.has(x)))].slice(0, 500) : [];
  if (Array.isArray(input.tenantIds) && input.tenantIds.length && !tenantIds.length) return { error: "Those businesses no longer exist. Choose again." };
  if (tenantIds.length && onSite) return { error: "The landing page is for everyone. Untick it to send only to chosen businesses." };
  const kind = KINDS.find((k) => k === input.kind) ?? "info";
  const display = DISPLAYS.find((d) => d === input.display) ?? "strip";
  const rawImage = typeof input.imageUrl === "string" ? input.imageUrl.trim() : "";
  let imageUrl: string | undefined;
  if (rawImage.startsWith("data:")) {
    if (!DATA_IMAGE.test(rawImage)) return { error: "That picture could not be read. Upload a JPG or PNG." };
    if (rawImage.length > MAX_DATA_IMAGE) return { error: "The picture is too big. Try a smaller one." };
    imageUrl = rawImage;
  } else if (rawImage.startsWith("/api/site-image?")) {
    // The address handed out for the uploaded picture: keep it (the caller passes the saved one in).
    imageUrl = typeof input.keepImage === "string" ? input.keepImage : undefined;
  } else if (rawImage) {
    const web = link(rawImage);
    if (!web || web.startsWith("/")) return { error: "The picture must be uploaded or be a web address (https://…)." };
    imageUrl = web;
  }
  return {
    kind, display, dismissible: input.dismissible !== false, imageUrl,
    title, message,
    linkUrl, linkLabel: linkUrl ? text(input.linkLabel, 40) || "Learn more" : undefined,
    onSite, onDashboards, onPortals, tenantIds: tenantIds.length ? tenantIds : undefined,
    active: input.active !== false,
    startsAt, endsAt,
  };
}

export function createAnnouncement(fields: Omit<AnnouncementRecord, "id" | "createdAt" | "updatedAt" | "by">, by: string) {
  const now = new Date().toISOString();
  const record: AnnouncementRecord = { id: `an_${crypto.randomBytes(5).toString("hex")}`, ...fields, createdAt: now, updatedAt: now, by };
  setPlatformSettings({ announcements: [record, ...allAnnouncements()].slice(0, MAX) });
  return record;
}

export function updateAnnouncement(id: string, patch: Partial<AnnouncementRecord>) {
  const list = allAnnouncements();
  const found = list.find((a) => a.id === id);
  if (!found) return null;
  const next = { ...found, ...patch, id: found.id, createdAt: found.createdAt, updatedAt: new Date().toISOString() };
  setPlatformSettings({ announcements: list.map((a) => (a.id === id ? next : a)) });
  return next;
}

export function deleteAnnouncement(id: string) {
  const list = allAnnouncements();
  if (!list.some((a) => a.id === id)) return false;
  setPlatformSettings({ announcements: list.filter((a) => a.id !== id) });
  return true;
}
