import { cleanGroupLink } from "@/server/community";
import { NextResponse } from "next/server";
import { BACKEND_PORT } from "@/server/provision";
import { DATA_DIR, addAudit, listAccounts, listTenants, platformSettings, setPlatformSettings, tenantData } from "@/server/store";
import { paystackEnabled } from "@/server/billing";
import { pricing } from "@/server/pricing";
import { mailConfig } from "@/server/mail";
import { deviceAlertSettings } from "@/server/superAlerts";
import { isDenied, requireSuper } from "@/server/superGuard";

/** Which outside services are set up (names only, never the keys). */
function services() {
  const superAccount = listAccounts().find((a) => a.role === "superadmin");
  const sms = (superAccount ? tenantData(superAccount.tenantId)?.state.smsSettings?.value : null) as { enabled?: boolean; gateway?: string } | null;
  return [
    { key: "paystack", label: "Subscription payments (Paystack)", ok: paystackEnabled(), fix: "Connect your Paystack account under Money → Receive payments. Until then nobody can pay you online." },
    { key: "price", label: "What businesses pay", ok: pricing().percentOn || pricing().flatOn, detail: [pricing().percentOn ? `${pricing().percentRate}% of sales` : "", pricing().flatOn ? `${pricing().currency} ${pricing().flatPrice} a router each month` : ""].filter(Boolean).join(" or "), fix: "Set your prices under Money → Receive payments." },
    { key: "email", label: "Email (Resend)", ok: mailConfig().ready, fix: "Set it up under Messages → Message setup. Needed for welcome mails, password resets and your sign-up alerts." },
    { key: "sms", label: "Platform SMS (your own account's SMS settings)", ok: Boolean(sms?.enabled && sms.gateway), detail: sms?.gateway || undefined, fix: "Connect your SMS account under Messages → Message setup. Used for owners' sign-in links and reset texts." },
    { key: "database", label: "Database backup (Supabase)", ok: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY), fix: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on Fly." },
    { key: "radius", label: "RADIUS (router logins)", ok: process.env.HOTSPOTPRO_RADIUS !== "off", fix: "HOTSPOTPRO_RADIUS is off on this server." },
  ];
}

function info() {
  const { groupInvites: _invites, welcomed: _welcomed, vault: _vault, signups: _signups, ...settings } = platformSettings();
  return {
    settings: { ...settings, signupAlerts: platformSettings().signupAlerts !== false, deviceAlerts: deviceAlertSettings(), publicPages: platformSettings().publicPages === true, watermark: platformSettings().watermarkOn === true },
    services: services(),
    system: {
      version: "2",
      node: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      production: process.env.NODE_ENV === "production",
      dataDir: DATA_DIR,
      backendPort: BACKEND_PORT,
      publicUrl: process.env.HOTSPOTPRO_PUBLIC_URL ?? null,
      setupCodeSet: Boolean(process.env.HOTSPOTPRO_SETUP_CODE),
      radius: process.env.HOTSPOTPRO_RADIUS === "off" ? "off" : { authPort: Number(process.env.HOTSPOTPRO_RADIUS_PORT || 1812), acctPort: Number(process.env.HOTSPOTPRO_RADIUS_ACCT_PORT || 1813) },
      businesses: listTenants().length,
    },
  };
}

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(info());
}

// { signupOpen } — switch public sign-up for new businesses on or off.
export async function PATCH(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { signupOpen?: boolean; signupAlerts?: boolean; ownersGroupLink?: string; installersGroupLink?: string; agentsGroupLink?: string; clientsGroupLink?: string; publicPages?: boolean; watermark?: boolean; deviceAlerts?: { sms?: unknown; email?: unknown; phone?: unknown } };
  if (body.deviceAlerts && typeof body.deviceAlerts === "object") {
    const { sms, email, phone } = body.deviceAlerts;
    const next = { ...platformSettings().deviceAlerts };
    if (typeof sms === "boolean") next.sms = sms;
    if (typeof email === "boolean") next.email = email;
    if (typeof phone === "string") {
      const number = phone.trim();
      if (number && !/^\+?[0-9][0-9 ()-]{7,19}$/.test(number)) return NextResponse.json({ message: "That phone number does not look right." }, { status: 400 });
      next.phone = number;
    }
    setPlatformSettings({ deviceAlerts: next });
    addAudit({ type: "settings", text: `${guard.email} changed the device alerts (text ${next.sms === false ? "OFF" : "ON"}, email ${next.email === false ? "OFF" : "ON"})`, actor: guard.email });
  }
  if (typeof body.signupAlerts === "boolean") {
    setPlatformSettings({ signupAlerts: body.signupAlerts });
    addAudit({ type: "settings", text: `${guard.email} turned sign-up alerts ${body.signupAlerts ? "ON" : "OFF"}`, actor: guard.email });
  }
  for (const key of ["ownersGroupLink", "agentsGroupLink", "installersGroupLink", "clientsGroupLink"] as const) {
    if (typeof body[key] !== "string") continue;
    const link = cleanGroupLink(body[key]);
    if (body[key]!.trim() && !link) return NextResponse.json({ message: "Use the group's invite link, like https://chat.whatsapp.com/AbC123…" }, { status: 400 });
    setPlatformSettings({ [key]: link });
    addAudit({ type: "settings", text: `${guard.email} set the ${key === "ownersGroupLink" ? "business owners" : key === "agentsGroupLink" ? "agents" : key === "installersGroupLink" ? "installers" : "WiFi clients"} WhatsApp group link`, actor: guard.email });
  }
  if (typeof body.publicPages === "boolean") {
    setPlatformSettings({ publicPages: body.publicPages });
    addAudit({ type: "settings", text: `${guard.email} turned public business pages ${body.publicPages ? "ON" : "OFF"}`, actor: guard.email });
  }
  if (typeof body.watermark === "boolean") {
    setPlatformSettings({ watermarkOn: body.watermark ? true : undefined });
    addAudit({ type: "settings", text: `${guard.email} turned the watermark on printed vouchers ${body.watermark ? "ON" : "OFF"}`, actor: guard.email });
  }
  if (typeof body.signupOpen === "boolean") {
    setPlatformSettings({ signupOpen: body.signupOpen });
    addAudit({ type: "settings", text: `${guard.email} turned public sign-up ${body.signupOpen ? "ON" : "OFF"}`, actor: guard.email });
  }
  return NextResponse.json(info());
}
