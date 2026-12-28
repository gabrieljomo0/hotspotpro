// Our team: the people who build the system (Super admin → Our team). Each person is a draft until the
// super admin publishes them; published people show at the bottom of the landing page, archived ones only
// in the super admin.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type BuilderRecord } from "./store";

export const BUILDER_STATUSES = ["draft", "published", "archived"] as const;
const MAX_PEOPLE = 100;
const MAX_PHOTO = 400_000;
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const listBuilders = (): BuilderRecord[] => platformSettings().builders ?? [];

/** Published people for the landing page; photos as an address, not the picture itself. */
export function publicBuilders() {
  return listBuilders().filter((b) => b.status === "published").map(({ id, name, role, about, work, qualifications, link, photo, updatedAt }) => ({
    id, name, role, about, work, qualifications, link,
    photoUrl: photo ? `/api/site-image?builder=${encodeURIComponent(id)}&v=${updatedAt}` : undefined,
  }));
}

/** The photo of a published person, or null. */
export function builderPhoto(id: string): string | null {
  const b = listBuilders().find((x) => x.id === id && x.status === "published");
  return b?.photo && PHOTO.test(b.photo) ? b.photo : null;
}

/** Add a person (no id) or change one. The status stays; a new person starts as a draft unless `publish`. */
export function saveBuilder(input: Record<string, unknown>): { builder: BuilderRecord } | { error: string } {
  const list = listBuilders();
  const old = list.find((b) => b.id === input.id);
  if (input.id && !old) return { error: "That person is no longer on the list." };
  if (!old && list.length >= MAX_PEOPLE) return { error: `At most ${MAX_PEOPLE} people.` };
  const name = text(input.name, 80), role = text(input.role, 80);
  if (!name) return { error: "Enter the person's name." };
  if (!role) return { error: "Enter what they do, e.g. Developer or Network engineer." };
  let link = text(input.link, 300);
  if (link) {
    try {
      const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("scheme");
      link = u.toString();
    } catch {
      return { error: "Their page must be a web address (https://…)." };
    }
  }
  const photo = typeof input.photo === "string" ? input.photo : "";
  if (photo && !PHOTO.test(photo)) return { error: "That photo could not be read. Upload a JPG or PNG." };
  if (photo.length > MAX_PHOTO) return { error: "That photo is too big. Use a smaller picture." };
  const builder: BuilderRecord = {
    id: old?.id ?? `bd_${crypto.randomBytes(5).toString("hex")}`, name, role,
    about: text(input.about, 600) || undefined, work: text(input.work, 1500) || undefined, qualifications: text(input.qualifications, 600) || undefined,
    link: link || undefined, photo: photo || undefined,
    status: input.publish === true ? "published" : (old?.status ?? "draft"), updatedAt: Date.now(),
  };
  setPlatformSettings({ builders: old ? list.map((b) => (b.id === old.id ? builder : b)) : [...list, builder] });
  return { builder };
}

export function setBuilderStatus(id: string, status: unknown): BuilderRecord | null {
  const next = BUILDER_STATUSES.find((s) => s === status);
  const old = listBuilders().find((b) => b.id === id);
  if (!next || !old) return null;
  const builder = { ...old, status: next, updatedAt: Date.now() };
  setPlatformSettings({ builders: listBuilders().map((b) => (b.id === id ? builder : b)) });
  return builder;
}

/** Move a person one place earlier among those with the same status (the order on the landing page). */
export function moveBuilderUp(id: string): boolean {
  const list = [...listBuilders()];
  const i = list.findIndex((b) => b.id === id);
  if (i < 0) return false;
  let j = i - 1;
  while (j >= 0 && list[j]!.status !== list[i]!.status) j -= 1;
  if (j < 0) return false;
  [list[i], list[j]] = [list[j]!, list[i]!];
  setPlatformSettings({ builders: list });
  return true;
}

export function removeBuilder(id: string): BuilderRecord | null {
  const old = listBuilders().find((b) => b.id === id);
  if (!old) return null;
  setPlatformSettings({ builders: listBuilders().filter((b) => b.id !== id) });
  return old;
}
