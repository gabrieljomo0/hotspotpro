// Certified installers: an installer registers a normal HotspotPro account (every account has Client
// Sites for installer work), then applies from Client Sites → Certified installer. The super admin
// approves them (Super admin → Installers); approved ones are listed on the public page (/installers).

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type InstallerApplicationRecord } from "./store";
import { siteView } from "./siteSettings";

/** Equipment brands an installer can say they work with. */
export const INSTALLER_BRANDS = ["MikroTik", "Ruijie", "UniFi", "TP-Link Omada", "Cudy", "Grandstream"];
/** Kept for older app versions that still read a region list; the form now takes any country and region. */
export const GHANA_REGIONS = [
  "Greater Accra", "Ashanti", "Central", "Eastern", "Western", "Western North", "Volta", "Oti",
  "Northern", "Savannah", "North East", "Upper East", "Upper West", "Bono", "Bono East", "Ahafo",
];
const MAX_APPS = 5000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function all(): InstallerApplicationRecord[] {
  return platformSettings().installerApps ?? [];
}

function webOrEmpty(raw: string): string | null {
  if (!raw) return "";
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** This account's own application, if any (newest first). */
export function myInstallerApp(accountId: string) {
  return [...all()].reverse().find((a) => a.accountId === accountId) ?? null;
}

export function applyAsInstaller(accountId: string, input: Record<string, unknown>) {
  if (!siteView().nav.installers) return { error: "Applications are closed right now." };
  const name = text(input.name, 80);
  const phone = text(input.phone, 30).replace(/[^0-9+]/g, "");
  const email = text(input.email, 120).toLowerCase();
  const region = text(input.region, 40);
  if (!name) return { error: "Enter your full name." };
  if (!/^\+?\d{9,15}$/.test(phone)) return { error: "Enter a phone number we can reach you on." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email does not look right." };
  if (!region) return { error: "Enter your country and region." };
  const brands = (Array.isArray(input.brands) ? input.brands : []).filter((b): b is string => typeof b === "string" && INSTALLER_BRANDS.includes(b));
  if (brands.length === 0) return { error: "Tick the equipment you can install." };
  const photoUrl = webOrEmpty(text(input.photoUrl, 500));
  if (photoUrl === null) return { error: "The photo must be a web address (https://…)." };

  const list = all();
  const existing = list.find((a) => (a.accountId === accountId || a.phone === phone) && a.status !== "rejected");
  if (existing) return { error: existing.status === "approved" ? "You are already a certified installer." : "We already have your application. We'll be in touch." };
  if (list.length >= MAX_APPS) return { error: "We can't take more applications right now. Try again later." };
  const record: InstallerApplicationRecord = {
    accountId,
    id: `ia_${crypto.randomBytes(5).toString("hex")}`,
    name, business: text(input.business, 80) || undefined, phone, email: email || undefined,
    region, town: text(input.town, 60) || undefined, brands, experience: text(input.experience, 600) || undefined,
    photoUrl: photoUrl || undefined, status: "pending", createdAt: new Date().toISOString(),
  };
  setPlatformSettings({ installerApps: [...list, record] });
  return { ok: true as const };
}

/** Approved installers, for the public page (no email, no notes). */
export function certifiedInstallers() {
  if (!siteView().nav.installers) return [];
  return all()
    .filter((a) => a.status === "approved")
    .sort((a, b) => a.region.localeCompare(b.region) || a.name.localeCompare(b.name))
    .map(({ id, name, business, phone, region, town, brands, photoUrl }) => ({ id, name, business, phone, region, town, brands, photoUrl }));
}

export function listInstallerApps() {
  return [...all()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function decideInstallerApp(id: string, action: "approve" | "reject" | "remove") {
  const list = all();
  const found = list.find((a) => a.id === id);
  if (!found) return false;
  const next = action === "remove"
    ? list.filter((a) => a.id !== id)
    : list.map((a) => (a.id === id ? { ...a, status: action === "approve" ? ("approved" as const) : ("rejected" as const), decidedAt: new Date().toISOString() } : a));
  setPlatformSettings({ installerApps: next });
  return true;
}
