// WhatsApp messages from the platform, through Arkesel's KOVA IQ (developers.arkesel.com, "WhatsApp Business API").
// WhatsApp only lets a business write first with a template Meta approved, so the super admin picks one approved template
// for the sign-up link, one for new accounts and one for online voucher buyers, and says what goes in each {{1}}, {{2}}… of it (Message setup).
// The token is in the vault. Nothing is sent until it is connected, switched on and a template is chosen.

import crypto from "node:crypto";
import { addSms, platformSettings, setPlatformSettings, withTenant } from "./store";
import { platformTenant, toInternational } from "./sms";
import { readKey } from "./vault";

/** What a template can be used for, and what can be put in it. */
export const WHATSAPP_USES = {
  signup: { link: "the link to create their password" },
  welcome: { name: "their first name", business: "the business name" },
  voucher: { code: "the voucher code", package: "the package", from: "the WiFi's name", ref: "the payment number" },
} as const;
export type WhatsAppUse = keyof typeof WHATSAPP_USES;
export type ChosenTemplate = { id: string; name: string; language: string; body: string; /** What goes in {{1}}, {{2}}… */ fields: string[] };
export type WhatsAppSettings = {
  org: string; on: boolean; inbox: string; inboxName: string;
  /** Send the text as well: WhatsApp accepts a message even when the number has no WhatsApp. */
  alsoSms: boolean;
  templates: Partial<Record<WhatsAppUse, ChosenTemplate>>;
};
export type Inbox = { id: string; name: string };
export type Template = { id: string; name: string; language: string; body: string; count: number; /** Why it cannot be used here. */ problem?: string };

const KOVA = (process.env.KOVA_API_URL || "https://kova-api.arkesel.com").replace(/\/+$/, "");
const EMPTY: WhatsAppSettings = { org: "", on: false, inbox: "", inboxName: "", alsoSms: true, templates: {} };
export const whatsappSettings = (): WhatsAppSettings => ({ ...EMPTY, ...(platformSettings().whatsapp ?? {}) });
export const ORG_ID = /^[A-Za-z0-9_-]{3,80}$/;
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

type Answer = { ok: true; data: unknown } | { ok: false; detail: string };
async function kova(token: string, path: string, body?: unknown): Promise<Answer> {
  try {
    const r = await fetch(`${KOVA}/ext-api/v1${path}`, {
      method: body ? "POST" : "GET",
      headers: { "X-API-Token": token, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const a = (await r.json().catch(() => ({}))) as { status?: string; message?: string; data?: unknown };
    if (r.ok && a.status === "success") return { ok: true, data: a.data };
    if (r.status === 401) return { ok: false, detail: "KOVA IQ did not accept the token. Copy it again from Settings, API Configuration." };
    if (r.status === 404) return { ok: false, detail: "KOVA IQ does not know that organization ID." };
    return { ok: false, detail: `KOVA IQ: ${a.message || `answered ${r.status}`}`.slice(0, 200) };
  } catch {
    return { ok: false, detail: "Could not reach KOVA IQ. Try again in a minute." };
  }
}
const rows = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];

/** The WhatsApp numbers of the account. Also how a token is checked. */
export async function whatsappInboxes(token = readKey("whatsapp"), org = whatsappSettings().org): Promise<{ inboxes: Inbox[] } | { error: string }> {
  if (!token || !org) return { error: "Connect KOVA IQ first." };
  const r = await kova(token, `/${encodeURIComponent(org)}/inboxes`);
  if (!r.ok) return { error: r.detail };
  return { inboxes: rows(r.data).filter((i) => str(i.afr_uuid) && (!i.status || i.status === "active")).map((i) => ({ id: str(i.afr_uuid), name: str(i.name) || "WhatsApp" })) };
}

/** The approved templates. One with a picture, or a link that changes, needs more than words: it cannot be used here. */
export async function whatsappTemplates(): Promise<{ templates: Template[] } | { error: string }> {
  const token = readKey("whatsapp"), { org } = whatsappSettings();
  if (!token || !org) return { error: "Connect KOVA IQ first." };
  const r = await kova(token, `/whatsapp-business/${encodeURIComponent(org)}/templates?status=APPROVED`);
  if (!r.ok) return { error: r.detail };
  return {
    templates: rows(r.data).filter((t) => str(t.status).toUpperCase() === "APPROVED").map((t) => {
      const parts = rows(t.components);
      const body = str(t.body) || str(parts.find((c) => str(c.type).toUpperCase() === "BODY")?.text);
      const places = [...new Set([...body.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]!))];
      const others = JSON.stringify([parts.filter((c) => str(c.type).toUpperCase() !== "BODY"), t.buttons ?? null]);
      const media = parts.some((c) => str(c.type).toUpperCase() === "HEADER" && !["", "TEXT"].includes(str(c.format).toUpperCase()));
      const problem = media ? "has a picture or file" : others.includes("{{") ? "has a changing title or button" : places.some((p, i) => p !== String(i + 1)) ? "has named places" : undefined;
      return { id: str(t.afr_uuid) || str(t.template_id), name: str(t.name), language: str(t.language), body, count: places.length, ...(problem ? { problem } : {}) };
    }).filter((t) => t.id),
  };
}

/** Save what the page sends; templates and the number are taken from KOVA IQ's own lists, never from the page. */
export async function saveWhatsApp(input: Record<string, unknown>): Promise<{ ok: true } | { error: string }> {
  const [a, b] = await Promise.all([whatsappInboxes(), whatsappTemplates()]);
  if ("error" in a) return a;
  if ("error" in b) return b;
  const inbox = a.inboxes.find((i) => i.id === input.inbox);
  if (!inbox) return { error: "Choose the WhatsApp number to send from." };
  const templates: WhatsAppSettings["templates"] = {};
  const asked = (input.templates ?? {}) as Record<string, { id?: unknown; fields?: unknown } | undefined>;
  for (const use of Object.keys(WHATSAPP_USES) as WhatsAppUse[]) {
    const want = asked[use];
    if (!want?.id) continue;
    const t = b.templates.find((x) => x.id === want.id);
    if (!t) return { error: "That template is not approved any more. Choose another." };
    if (t.problem) return { error: `"${t.name}" ${t.problem}, so it cannot be used here. Choose one with only words.` };
    const fields = (Array.isArray(want.fields) ? want.fields : []).map(String).slice(0, t.count);
    if (fields.length !== t.count || fields.some((f) => !Object.hasOwn(WHATSAPP_USES[use], f))) return { error: `Say what goes in every place of "${t.name}".` };
    if (use === "voucher" && !fields.includes("code")) return { error: `"${t.name}" has no place for the voucher code.` };
    if (use === "signup" && !fields.includes("link")) return { error: `"${t.name}" has no place for the link.` };
    templates[use] = { id: t.id, name: t.name, language: t.language, body: t.body, fields };
  }
  const on = input.on === true;
  if (on && !Object.keys(templates).length) return { error: "Choose at least one template first." };
  setPlatformSettings({ whatsapp: { ...whatsappSettings(), on, inbox: inbox.id, inboxName: inbox.name, alsoSms: input.alsoSms !== false, templates } });
  return { ok: true };
}

export const whatsappReady = (use: WhatsAppUse) => { const s = whatsappSettings(); return s.on && !!s.org && !!s.inbox && !!s.templates[use] && !!readKey("whatsapp"); };

/** Send one template message. `values` fill its places; words from strangers must already be cleaned. */
export async function sendWhatsApp(use: WhatsAppUse, to: string, values: Record<string, string>): Promise<{ ok: boolean; detail: string }> {
  const s = whatsappSettings(), t = s.templates[use];
  if (!t || !whatsappReady(use)) return { ok: false, detail: "WhatsApp is not connected." };
  // New accounts come from public pages, where no business is chosen: a number without a country code is the platform's own.
  const platform = platformTenant();
  if (!platform) return { ok: false, detail: "No super admin account." };
  const filled = t.fields.map((f) => (values[f] ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "-");
  const r = await kova(readKey("whatsapp"), `/whatsapp-business/${encodeURIComponent(s.org)}/send-template-message`, {
    to: withTenant(platform, () => toInternational(to)), inbox_id: s.inbox, template_id: t.id,
    components: filled.length ? [{ type: "body", parameters: filled.map((text) => ({ type: "text", text })) }] : [],
  });
  const detail = r.ok ? "Accepted by WhatsApp." : r.detail;
  withTenant(platform, () => addSms({ id: crypto.randomUUID(), to, text: t.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => filled[Number(n) - 1] ?? ""), gateway: "whatsapp", status: r.ok ? "sent" : "failed", detail, createdAt: new Date().toISOString() }));
  return { ok: r.ok, detail };
}
