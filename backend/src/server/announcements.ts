// Announcements: short notices the super admin posts for people visiting the website and/or
// for everyone signed in to a business dashboard ("what's coming up", offers, maintenance).

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type AnnouncementRecord } from "./store";

export type Audience = "site" | "dashboards";
export type AnnouncementInput = {
  title?: unknown; message?: unknown; linkUrl?: unknown; linkLabel?: unknown;
  onSite?: unknown; onDashboards?: unknown; active?: unknown; startsAt?: unknown; endsAt?: unknown;
};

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

/** What one audience sees now, newest first, without the admin-only fields. */
export function liveFor(audience: Audience) {
  return allAnnouncements()
    .filter((a) => isLive(a) && (audience === "site" ? a.onSite : a.onDashboards))
    .slice(0, 5)
    .map(({ id, title, message, linkUrl, linkLabel, updatedAt }) => ({ id, title, message, linkUrl, linkLabel, updatedAt }));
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
  if (!onSite && !onDashboards) return { error: "Choose who should see it: the website, business dashboards, or both." };
  return {
    title, message,
    linkUrl, linkLabel: linkUrl ? text(input.linkLabel, 40) || "Learn more" : undefined,
    onSite, onDashboards,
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
