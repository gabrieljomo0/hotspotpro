// HotspotPro's own support contact, shown on the public site and the legal pages.
// Set NEXT_PUBLIC_SUPPORT_EMAIL / NEXT_PUBLIC_SUPPORT_PHONE in Vercel; anything left empty is not shown.
export const SUPPORT_EMAIL = (process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "").trim();
export const SUPPORT_PHONE = (process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "").trim();
export const BUSINESS_LOCATION = "Accra, Ghana";

/** Best way to reach support: email first, then a phone call. */
export function supportHref() {
  if (SUPPORT_EMAIL) return `mailto:${SUPPORT_EMAIL}`;
  if (SUPPORT_PHONE) return `tel:${SUPPORT_PHONE.replace(/[^0-9+]/g, "")}`;
  return "";
}
