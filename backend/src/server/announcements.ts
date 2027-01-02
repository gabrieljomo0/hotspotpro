// Announcements: short notices the super admin posts for people visiting the website and/or
// for everyone signed in to a business dashboard ("what's coming up", offers, maintenance).

import crypto from "node:crypto";
import { getState, listTenants, platformSettings, setPlatformSettings, setState, type AnnouncementRecord } from "./store";
import { countryOfZone, holidaySettings, holidaysNow } from "./holidays";
import { liveWish } from "./greetings";
import { acceptsPlatformAds } from "./portalAds";
import { region } from "./region";
import { DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";
import { GREETING_VIDEO_PATH } from "./supabaseRemote";

/** "agents": the agent dashboards. They get the greetings of the business dashboards, not its notices and adverts. */
export type Audience = "site" | "dashboards" | "portal" | "agents";
export type AnnouncementInput = {
  title?: unknown; message?: unknown; linkUrl?: unknown; linkLabel?: unknown;
  onSite?: unknown; onDashboards?: unknown; onPortals?: unknown; tenantIds?: unknown; active?: unknown; startsAt?: unknown; endsAt?: unknown;
  kind?: unknown; display?: unknown; dismissible?: unknown; imageUrl?: unknown;
  sticker?: unknown; effect?: unknown; video?: unknown;
  /** Set by the server when editing: the picture already saved. */
  keepImage?: unknown;
};

const KINDS = ["info", "greeting", "advert", "alert", "maintenance"] as const;
const DISPLAYS = ["strip", "popup", "corner"] as const;

const EFFECTS = ["snow", "confetti", "hearts"] as const;

const MAX = 50;

/** Published with the update, so the first greeting is there without posting it. It can be edited, stopped or deleted like any other. */
const FIRST_GREETING: AnnouncementRecord = {
  id: "an_christmas2026",
  title: "Merry Christmas!",
  message: "Wishing you and your family joy and peace.",
  kind: "greeting", display: "popup", sticker: "🎄", effect: "snow",
  onSite: true, onDashboards: false, onPortals: true,
  active: true, dismissible: true,
  endsAt: "2026-12-27T00:00:00.000Z",
  createdAt: "2026-12-24T08:00:00.000Z", updatedAt: "2026-12-24T08:00:00.000Z", by: "HotspotPro",
};

export function allAnnouncements(): AnnouncementRecord[] {
  const { announcements = [], firstGreetingSaved } = platformSettings();
  return firstGreetingSaved ? announcements : [FIRST_GREETING, ...announcements];
}
const saveAll = (announcements: AnnouncementRecord[]) => setPlatformSettings({ announcements, firstGreetingSaved: true });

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

/** Wishes never stand in front of somebody's work: on the dashboards they are a banner at the top. */
const inside = (audience: Audience) => audience === "dashboards" || audience === "agents";

/** What this person closed on a dashboard. Remembered for the account, so it does not come back on another phone or browser. */
const CLOSED = "closedNotices";
const closedBy = (sub: string) => ((getState(CLOSED)?.value as Record<string, string[]> | undefined)?.[sub] ?? []);
const closeKey = (a: { id: string; updatedAt: string }) => `${a.id}@${a.updatedAt}`;
export const notClosed = (sub: string) => { const gone = closedBy(sub); return (a: { id: string; updatedAt: string; dismissible?: boolean }) => a.dismissible === false || !gone.includes(closeKey(a)); };
export function closeNotice(audience: Audience, tenantId: string, sub: string, id: string) {
  const a = liveFor(audience, tenantId).find((x) => x.id === id);
  if (!a || a.dismissible === false || closedBy(sub).includes(closeKey(a))) return;
  const all = (getState(CLOSED)?.value ?? {}) as Record<string, string[]>;
  setState(CLOSED, { ...all, [sub]: [...closedBy(sub).slice(-40), closeKey(a)] }, "server");
}

/** The calendar's greetings for one audience. Dashboards and portals follow the business's country, the landing
 *  page the visitor's time zone. */
function calendarFor(audience: Audience, tenantId: string | null | undefined, zone: string | null | undefined, now: number) {
  const s = holidaySettings();
  if (s.off || (audience === "site" ? s.hideSite : audience === "portal" ? s.hidePortals : s.hideDashboards)) return [];
  return holidaysNow(audience === "site" || !tenantId ? countryOfZone(zone) : region(), now)
    // Christmas 2026 has its own greeting there (FIRST_GREETING), which may have been edited or stopped.
    .filter((h) => audience === "dashboards" || audience === "agents" || h.id !== "christmas" || !h.date.startsWith("2026"))
    .map((h) => ({
      // Closed in a browser: stays closed until the words change.
      id: `hol_${h.id}_${h.date.slice(0, 4)}`, title: h.title, message: h.message, updatedAt: h.title + h.message,
      kind: "greeting" as const, display: inside(audience) ? ("strip" as const) : s.display ?? ("strip" as const), dismissible: true, sticker: h.sticker || undefined, effect: h.effect || undefined,
      holiday: h.id,
    }));
}

/** What one audience sees now, newest first, without the admin-only fields, then the calendar's greetings.
 *  Dashboards and captive portals pass the business they belong to; the landing page the visitor's time zone. */
export function liveFor(audience: Audience, tenantId?: string | null, zone?: string | null) {
  const posted = postedFor(audience, tenantId);
  // The business's own wish comes first on its own login page.
  const own = audience === "portal" && tenantId ? liveWish() : null;
  const rest = [...posted, ...calendarFor(audience, tenantId, zone, Date.now()).filter((h) => !posted.some((a) => a.title === h.title))];
  // The same wish from both is shown once.
  return (own ? [own, ...rest.filter((a) => a.title.toLowerCase() !== own.title.toLowerCase())] : rest).slice(0, 5);
}

function postedFor(audience: Audience, tenantId?: string | null) {
  // Our adverts show on a business's own login page only when its owner accepted them (Settings → Adverts).
  const noAds = audience === "portal" && !acceptsPlatformAds(tenantId);
  return allAnnouncements()
    .filter((a) => isLive(a) && !(noAds && a.kind === "advert") && (audience === "site" ? a.onSite : (audience === "portal" ? a.onPortals === true : a.onDashboards && (audience === "dashboards" || a.kind === "greeting")) && forBusiness(a, tenantId)))
    .slice(0, 5)
    .map(({ id, title, message, linkUrl, linkLabel, updatedAt, kind, display, dismissible, imageUrl, endsAt, sticker, effect, video }) => ({
      id, title, message, linkUrl, linkLabel, updatedAt, endsAt,
      kind: kind ?? "info", display: inside(audience) && kind === "greeting" && (title || message) && !imageUrl && !video ? "strip" : display ?? "strip",
      dismissible: dismissible !== false || (inside(audience) && kind === "greeting"),
      // An uploaded picture is served from its own address so the list stays small.
      imageUrl: imageUrl && DATA_IMAGE.test(imageUrl) ? `/api/site-image?announcement=${encodeURIComponent(id)}&v=${updatedAt}` : imageUrl,
      sticker, effect,
      videoUrl: video ? `/api/site-video?announcement=${encodeURIComponent(id)}&v=${updatedAt}` : undefined,
    }));
}

/** The uploaded picture of one announcement (for /api/site-image), or null. */
export function announcementImage(id: string): string | null {
  const a = allAnnouncements().find((x) => x.id === id);
  return a?.imageUrl && DATA_IMAGE.test(a.imageUrl) ? a.imageUrl : null;
}

/** The uploaded video of one announcement (for /api/site-video), or null. */
export function announcementVideo(id: string): string | null {
  return allAnnouncements().find((x) => x.id === id)?.video ?? null;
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
  const rawSticker = text(input.sticker, 16);
  const sticker = /^\p{Extended_Pictographic}/u.test(rawSticker) ? rawSticker : undefined;
  const effect = EFFECTS.find((e) => e === input.effect);
  const rawVideo = text(input.video, 80);
  if (rawVideo && !GREETING_VIDEO_PATH.test(rawVideo)) return { error: "That video could not be read. Upload it again." };
  const video = rawVideo || undefined;
  if (!title && !message) {
    if (!imageUrl && !video && !sticker) return { error: "Add some words, a sticker, a picture or a video." };
    if (display === "strip") return { error: "A strip needs a title or a message. Choose the pop-up or the corner card to show only a picture, sticker or video." };
  }
  return {
    kind, display, dismissible: input.dismissible !== false, imageUrl, sticker, effect, video,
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
  saveAll([record, ...allAnnouncements()].slice(0, MAX));
  return record;
}

export function updateAnnouncement(id: string, patch: Partial<AnnouncementRecord>) {
  const list = allAnnouncements();
  const found = list.find((a) => a.id === id);
  if (!found) return null;
  const next = { ...found, ...patch, id: found.id, createdAt: found.createdAt, updatedAt: new Date().toISOString() };
  saveAll(list.map((a) => (a.id === id ? next : a)));
  return next;
}

export function deleteAnnouncement(id: string) {
  const list = allAnnouncements();
  if (!list.some((a) => a.id === id)) return false;
  saveAll(list.filter((a) => a.id !== id));
  return true;
}
