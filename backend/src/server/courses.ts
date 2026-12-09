// Courses: training the super admin lists on the public Learn page (MikroTik, networking,
// running a hotspot business…). Stored with the platform settings, in the order shown.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type CourseRecord } from "./store";

export type CourseInput = {
  title?: unknown; summary?: unknown; level?: unknown; format?: unknown; duration?: unknown; price?: unknown;
  startsAt?: unknown; enrollUrl?: unknown; enrollLabel?: unknown; imageUrl?: unknown; published?: unknown;
  language?: unknown; previewUrl?: unknown; platforms?: unknown;
};
type CourseFields = Omit<CourseRecord, "id" | "createdAt" | "updatedAt" | "by">;

const MAX = 100;
export const LEVELS = ["Beginner", "Intermediate", "Advanced", "All levels"];
export const LANGUAGES = ["English", "Twi"];

export function allCourses(): CourseRecord[] {
  return platformSettings().courses ?? [];
}

/** What visitors see: published courses, without the admin-only fields. */
export function publishedCourses() {
  return allCourses()
    .filter((c) => c.published)
    // The extra link (enrollUrl) is only for learners on the course, so it is not listed here.
    // Free preview lessons are shown in full; the rest only by title.
    .map(({ id, title, summary, level, format, duration, price, startsAt, imageUrl, lessons, language, previewUrl }) => ({
      id, title, summary, level, format, duration, price, startsAt, imageUrl, language: language ?? "English", previewUrl,
      lessonCount: lessons?.length ?? 0,
      previewLessons: (lessons ?? []).filter((l) => l.preview),
    }));
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function date(v: unknown): string | undefined | null {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) return null;
  return new Date(v).toISOString();
}
/** Web links only (or a page on this site for the enroll button). */
function link(v: unknown, allowPath: boolean): string | undefined | null {
  const raw = text(v, 500);
  if (!raw) return undefined;
  if (allowPath && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Check and tidy what the form sent. Returns an error message or the clean fields. */
export function clean(input: CourseInput): { error: string } | CourseFields {
  const title = text(input.title, 120);
  if (!title) return { error: "Give the course a title." };
  const summary = text(input.summary, 1000);
  const level = LEVELS.includes(text(input.level, 20)) ? text(input.level, 20) : "Beginner";
  const price = typeof input.price === "number" ? input.price : Number(text(input.price, 20) || 0);
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { error: "The price must be a number of cedis (0 for free)." };
  const startsAt = date(input.startsAt);
  if (startsAt === null) return { error: "The start date is not valid." };
  const enrollUrl = link(input.enrollUrl, true);
  if (enrollUrl === null) return { error: "The enroll link must be a web address (https://…) or a page on this site (/…)." };
  const imageUrl = link(input.imageUrl, false);
  if (imageUrl === null) return { error: "The picture must be a web address (https://…)." };
  const previewUrl = link(input.previewUrl, false);
  if (previewUrl === null) return { error: "The snippet video must be a web address (https://…)." };
  const platforms: { name: string; url: string }[] = [];
  for (const raw of Array.isArray(input.platforms) ? input.platforms.slice(0, 10) : []) {
    const row = (raw ?? {}) as { name?: unknown; url?: unknown };
    const url = link(row.url, false);
    if (url === undefined) continue;
    if (url === null) return { error: "Each full-course link must be a web address (https://…)." };
    platforms.push({ name: text(row.name, 40) || "Link", url });
  }
  const language = LANGUAGES.includes(text(input.language, 20)) ? text(input.language, 20) : "English";
  return {
    title, summary, level,
    format: text(input.format, 60) || undefined,
    duration: text(input.duration, 40) || undefined,
    price: Math.round(price * 100) / 100,
    startsAt,
    enrollUrl, enrollLabel: text(input.enrollLabel, 40) || undefined,
    imageUrl,
    language, previewUrl, platforms,
    published: input.published !== false,
  };
}

export function createCourse(fields: CourseFields, by: string) {
  const now = new Date().toISOString();
  const record: CourseRecord = { id: `co_${crypto.randomBytes(5).toString("hex")}`, ...fields, createdAt: now, updatedAt: now, by };
  setPlatformSettings({ courses: [...allCourses(), record].slice(-MAX) });
  return record;
}

export function updateCourse(id: string, patch: Partial<CourseRecord>) {
  const list = allCourses();
  const found = list.find((c) => c.id === id);
  if (!found) return null;
  const next = { ...found, ...patch, id: found.id, createdAt: found.createdAt, updatedAt: new Date().toISOString() };
  setPlatformSettings({ courses: list.map((c) => (c.id === id ? next : c)) });
  return next;
}

/** Move a course one place up or down in the list. */
export function moveCourse(id: string, direction: "up" | "down") {
  const list = [...allCourses()];
  const i = list.findIndex((c) => c.id === id);
  if (i < 0) return false;
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return true;
  [list[i], list[j]] = [list[j], list[i]];
  setPlatformSettings({ courses: list });
  return true;
}

export function deleteCourse(id: string) {
  const list = allCourses();
  if (!list.some((c) => c.id === id)) return false;
  setPlatformSettings({ courses: list.filter((c) => c.id !== id) });
  return true;
}
