import { listAccounts, platformSettings } from "./store";
import { readKey } from "./vault";

// Emails go through Resend. The key and the "from" address are saved by the super admin (Message setup) or
// set on the server (RESEND_API_KEY, HOTSPOTPRO_MAIL_FROM). Without them nothing is sent and accounts still work.

const SITE = () => (process.env.HOTSPOTPRO_PUBLIC_URL || "https://hotspotpro-mu.vercel.app").replace(/\/+$/, "");
const API = (process.env.RESEND_API_URL || "https://api.resend.com").replace(/\/+$/, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function mailConfig() {
  const saved = readKey("resend");
  const key = saved || (process.env.RESEND_API_KEY ?? "").trim();
  const from = (saved && platformSettings().mailFrom) || (process.env.HOTSPOTPRO_MAIL_FROM ?? "").trim() || platformSettings().mailFrom || "";
  return { key, from, ready: !!key && !!from };
}

async function resend(path: string, body: unknown): Promise<{ ok: boolean; detail: string }> {
  const { key, ready } = mailConfig();
  if (!ready) return { ok: false, detail: "Email is not set up yet." };
  try {
    const response = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return { ok: true, detail: "" };
    const answer = (await response.json().catch(() => ({}))) as { message?: string };
    return { ok: false, detail: answer.message || `Resend answered ${response.status}.` };
  } catch {
    return { ok: false, detail: "Could not reach Resend. Try again in a minute." };
  }
}

/** One plain email, with the reason when it could not be sent. */
export async function sendMailDetailed(to: string, subject: string, text: string) {
  if (!EMAIL.test(to)) return { ok: false, detail: "That email does not look right." };
  return resend("/emails", { from: mailConfig().from, to: [to], subject: subject.slice(0, 120), text });
}

/** A plain email (alerts, links). False when it was not sent. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  return (await sendMailDetailed(to, subject, text)).ok;
}

/** The same email to many people, each getting their own copy (nobody sees the others). */
export async function sendMailToMany(list: string[], subject: string, text: string) {
  let sent = 0, failed = 0, detail = "";
  for (let i = 0; i < list.length; i += 100) {
    if (i) await new Promise((r) => setTimeout(r, 600)); // Resend allows about two calls a second
    const part = list.slice(i, i + 100);
    const r = await resend("/emails/batch", part.map((to) => ({ from: mailConfig().from, to: [to], subject: subject.slice(0, 120), text })));
    if (r.ok) sent += part.length;
    else { failed += part.length; detail = r.detail; }
  }
  return { sent, failed, detail };
}

/** Welcome mail for a new account; `message` is the super admin's own wording. */
export async function sendWelcomeEmail(to: string, name: string, message = ""): Promise<boolean> {
  return sendMail(to, "Your HotspotPro account is ready",
    `Hello ${name},\n\n${message ? `${message}\n\n` : "Your HotspotPro account is ready.\n"}Sign in with this email: ${to}\n${SITE()}/login\n\nThank you for using our system.\n`);
}

/** Tell the platform owner (super admin) that a new business signed up. Off when they switch it off. */
export async function alertSuperAdmin(business: string, name: string, email: string, phone: string, referredBy: string | null): Promise<boolean> {
  if (platformSettings().signupAlerts === false) return false;
  const to = listAccounts().find((a) => a.role === "superadmin")?.email ?? "";
  if (!to) return false;
  const lines = [
    `A new business signed up on HotspotPro.`,
    ``,
    `Business: ${business}`,
    `Owner: ${name}`,
    email ? `Email: ${email}` : "",
    phone ? `Phone: ${phone}` : "",
    referredBy ? `Referred by: ${referredBy}` : "",
    ``,
    `See it in your super admin: ${SITE()}/super-admin/businesses`,
  ].filter((l, i, all) => l !== "" || (all[i - 1] ?? "") !== "");
  return sendMail(to, `New sign-up: ${business}`, `${lines.join("\n")}\n`);
}
