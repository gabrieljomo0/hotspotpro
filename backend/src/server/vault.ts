// The platform's own account keys (Paystack, Resend, Claude, WhatsApp), pasted by the super admin on "Receive payments",
// "Message setup" and "Help tickets". They are encrypted before they are saved, so the data file and its backups never hold a
// readable key, and no page ever gets one back: only the last four characters are shown.

import crypto from "node:crypto";
import { deriveKey } from "./auth";
import { platformSettings, setPlatformSettings, type VaultItem } from "./store";

export type VaultName = "paystack" | "resend" | "anthropic" | "whatsapp";
const cache = new Map<string, string>();

export function saveKey(name: VaultName, value: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey("vault"), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const item: VaultItem = { data: [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64")).join("."), last4: value.slice(-4), at: new Date().toISOString() };
  setPlatformSettings({ vault: { ...(platformSettings().vault ?? {}), [name]: item } });
}

export function removeKey(name: VaultName) {
  const rest = { ...(platformSettings().vault ?? {}) };
  delete rest[name];
  setPlatformSettings({ vault: rest });
}

/** The saved key, or "" when none is saved (or it was locked with another server's secret). */
export function readKey(name: VaultName): string {
  const item = platformSettings().vault?.[name];
  if (!item) return "";
  const known = cache.get(item.data);
  if (known !== undefined) return known;
  let value = "";
  try {
    const [iv, tag, body] = item.data.split(".").map((p) => Buffer.from(p, "base64"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey("vault"), iv!);
    decipher.setAuthTag(tag!);
    value = Buffer.concat([decipher.update(body!), decipher.final()]).toString("utf8");
  } catch {
    console.error(`[vault] the saved ${name} key cannot be opened; paste it again in super admin`);
  }
  cache.clear();
  cache.set(item.data, value);
  return value;
}

/** What a page may show about a key. */
export function keyInfo(name: VaultName, onServer: boolean) {
  const item = platformSettings().vault?.[name];
  const works = !!item && !!readKey(name);
  return { connected: works || onServer, source: works ? ("saved" as const) : onServer ? ("server" as const) : null, last4: works ? item!.last4 : "", at: works ? item!.at : null };
}
