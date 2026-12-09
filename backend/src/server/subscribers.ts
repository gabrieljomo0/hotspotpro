// People who subscribe to updates on the public Subscribe page (/subscribe). They pick the topics
// the super admin offers (Super admin → Website). The super admin sees them under Subscribers.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type SubscriberRecord } from "./store";
import { publicSite } from "./siteSettings";

const MAX_SUBSCRIBERS = 20000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function all(): SubscriberRecord[] {
  return platformSettings().subscribers ?? [];
}

/** Ghana numbers kept as 0XXXXXXXXX where possible, so the same person matches. */
function cleanPhone(raw: string) {
  const d = raw.replace(/[^0-9+]/g, "");
  if (/^\+?233\d{9}$/.test(d)) return `0${d.slice(-9)}`;
  return d;
}

export function subscribe(input: Record<string, unknown>) {
  const site = publicSite();
  if (!site.nav.subscribe) return { error: "Subscribing is closed right now." };
  const name = text(input.name, 80);
  const email = text(input.email, 120).toLowerCase();
  const phone = cleanPhone(text(input.phone, 30));
  if (!name) return { error: "Enter your name." };
  if (!email && !phone) return { error: "Enter your WhatsApp number or email so we can reach you." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email does not look right." };
  if (phone && !/^\+?\d{9,15}$/.test(phone)) return { error: "That phone number does not look right." };
  const offered = new Set(site.topics.map((t) => t.id));
  const topics = (Array.isArray(input.topics) ? input.topics : []).filter((t): t is string => typeof t === "string" && offered.has(t));
  if (offered.size > 0 && topics.length === 0) return { error: "Tick at least one thing you want to hear about." };

  const list = [...all()];
  const now = new Date().toISOString();
  const found = list.findIndex((s) => (email && s.email === email) || (phone && s.phone === phone));
  if (found >= 0) {
    const prev = list[found]!;
    list[found] = { ...prev, name, email: email || prev.email, phone: phone || prev.phone, topics: [...new Set([...prev.topics, ...topics])], updatedAt: now };
  } else {
    if (list.length >= MAX_SUBSCRIBERS) return { error: "We can't take more sign-ups right now. Try again later." };
    list.push({ id: `sb_${crypto.randomBytes(5).toString("hex")}`, name, email: email || undefined, phone: phone || undefined, topics, createdAt: now });
  }
  setPlatformSettings({ subscribers: list });
  return { ok: true as const, updated: found >= 0 };
}

export function listSubscribers() {
  const topics = new Map(publicSiteTopics().map((t) => [t.id, t.label]));
  return [...all()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) => ({ ...s, topicLabels: s.topics.map((t) => topics.get(t) ?? "Removed topic") }));
}

function publicSiteTopics() {
  return platformSettings().site?.subscribeTopics ?? [
    { id: "tp_courses", label: "New courses and classes" },
    { id: "tp_updates", label: "HotspotPro updates" },
    { id: "tp_offers", label: "Offers and discounts" },
  ];
}

export function removeSubscriber(id: string) {
  const list = all();
  const next = list.filter((s) => s.id !== id);
  if (next.length === list.length) return false;
  setPlatformSettings({ subscribers: next });
  return true;
}
