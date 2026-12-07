import { listAccounts, platformSettings } from "./store";

// Welcome mail for a new account. Sends only when a mail provider is configured.
// Without one, the account still exists and the person signs in with the email they typed.

const SITE = () => (process.env.HOTSPOTPRO_PUBLIC_URL || "https://hotspotpro-mu.vercel.app").replace(/\/+$/, "");

export async function sendWelcomeEmail(to: string, name: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.HOTSPOTPRO_MAIL_FROM;
  if (!key || !from) return false;
  const site = SITE();
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "Your HotspotPro account is ready",
        text: `Hello ${name},\n\nYour HotspotPro account is ready.\nSign in with this email: ${to}\n${site}/login\n\nThank you for using our system.\n`,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** A plain email (router alerts). Sends only when a mail provider (Resend) is configured. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.HOTSPOTPRO_MAIL_FROM;
  if (!key || !from || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: subject.slice(0, 120), text }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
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
