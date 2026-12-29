import os from "node:os";
import type { NextConfig } from "next";

// Phones and routers open the website by this computer's network address; allow every address it has in development.
const LAN = Object.values(os.networkInterfaces()).flatMap((list) => list ?? []).filter((i) => i.family === "IPv4" && !i.internal).map((i) => i.address);

// The website (this folder) only draws the screens. Everything it saves or checks
// is done by the backend (the ../backend folder, a separate server). The website's
// own server forwards every /api request to it, so the browser only ever talks to
// one address and the login cookie works as normal.
const BACKEND = (process.env.HOTSPOTPRO_BACKEND_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // The test copy (start-test) builds into its own folder so it never disturbs the real one.
  distDir: process.env.HOTSPOTPRO_DIST_DIR || ".next",
  allowedDevOrigins: ["127.0.0.1", ...LAN],
  // Do not announce the framework.
  poweredByHeader: false,
  // An opened device page (proxy.ts) needs its addresses exactly as the device wrote them.
  skipTrailingSlashRedirect: true,
  // Security headers on every page. The CSP stops other sites framing the app and blocks plugins and
  // foreign <base> tags; scripts and styles stay as Next.js needs them.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
        ],
      },
    ];
  },
  // Subscription, payment history and plans moved into Payment (Plans, and Subscription with the history). Old links (and the Paystack return
  // link) still land on the right tab; the ?query is kept.
  async redirects() {
    return [
      // The first address (Vercel's own) sends everyone to the real one, so there is one site for people and for Google.
      // The API stays where it is: routers set up long ago still call it there, and they do not follow a redirect.
      { source: "/:path((?!api/|webhooks/|_next/|sw\\.js).*)", has: [{ type: "host", value: "hotspotpro-mu\\.vercel\\.app" }], destination: "https://hotspotpro.jomolin.com/:path", permanent: true },
      { source: "/landing-page", destination: "/", permanent: true },
      // Cloud Gateway was renamed Virtual Gateway.
      { source: "/dashboards/configuration/cloud-gateway", destination: "/dashboards/configuration/virtual-gateway", permanent: false },
      { source: "/dashboards/configuration/cloud-gateway/:path*", destination: "/dashboards/configuration/virtual-gateway/:path*", permanent: false },
      // Agent permissions are set on each agent's own page; usage per customer is on Data Usage.
      { source: "/dashboards/agents/permissions", destination: "/dashboards/agents", permanent: false },
      { source: "/dashboards/analytics/usage", destination: "/dashboards/analytics/data-usage", permanent: false },
      // The captive portal is set per router now (Routers -> a router -> Captive Portal).
      // Settings -> Hotspot moved to Routers -> Settings for all routers (agents' business rules are on its Agents tab).
      // Loyalty and Voucher Cleanup moved there too.
      { source: "/dashboards/settings/loyalty", destination: "/dashboards/configuration/routers?settings=loyalty", permanent: false },
      { source: "/dashboards/settings/voucher-cleanup", destination: "/dashboards/configuration/routers?settings=cleanup", permanent: false },
      // Buyers' contacts and the customers' WhatsApp group are kept by the super admin only.
      // Router offline texts, bell alerts and the WhatsApp group moved onto Settings → Messages & alerts.
      // Role tick boxes were never saved or enforced; Settings → Roles shows the real rules.
      { source: "/dashboards/settings/users/access-roles/:path*", destination: "/dashboards/settings/roles", permanent: false },
      // SMS & Email never sent anything; texts live on Settings → Messages & alerts. Feedback had no way in for customers.
      { source: "/dashboards/settings/sms-email", destination: "/dashboards/settings/sms", permanent: false },
      { source: "/dashboards/users/feedback", destination: "/dashboards", permanent: false },
      // Mobile Money was the same page as Settings → Payments.
      { source: "/dashboards/configuration/momo-integration", destination: "/dashboards/settings/payments", permanent: false },
      { source: "/dashboards/settings/notifications", destination: "/dashboards/settings/sms", permanent: false },
      { source: "/dashboards/settings/alerts", destination: "/dashboards/settings/sms", permanent: false },
      { source: "/dashboards/settings/whatsapp", destination: "/dashboards/settings/sms", permanent: false },
      { source: "/dashboards/users/contacts", destination: "/dashboards", permanent: false },
      { source: "/dashboards/users/leads", destination: "/dashboards", permanent: false },
      { source: "/dashboards/settings/hotspot", destination: "/dashboards/configuration/routers?settings=1", permanent: false },
      { source: "/dashboards/settings/captive-portal", destination: "/dashboards/configuration/routers", permanent: false },
      { source: "/dashboards/settings/subscription", destination: "/dashboards/payments/subscription", permanent: false },
      { source: "/dashboards/settings/payment-history", destination: "/dashboards/payments/subscription", permanent: false },
      { source: "/dashboards/payments/history", destination: "/dashboards/payments/subscription", permanent: false },
      { source: "/dashboards/subscription", destination: "/dashboards/payments", permanent: false },
      { source: "/dashboards/payments/plans", destination: "/dashboards/payments", permanent: false },
    ];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${BACKEND}/api/:path*` },
      // The Payments screen shows the callback as /webhooks/hubtel.
      { source: "/webhooks/hubtel", destination: `${BACKEND}/api/webhooks/hubtel` },
      { source: "/webhooks/paystack", destination: `${BACKEND}/api/webhooks/paystack` },
    ];
  },
};

export default nextConfig;
