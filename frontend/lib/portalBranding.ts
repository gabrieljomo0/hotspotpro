// Everything an owner can brand on the customer portal (Captive Portal → Design), in the shape the
// real portal (/portal) and the dashboard live preview both read. The backend returns the same
// shape from /api/portal/config (hotspotPages.ts portalDesign), already cleaned.

export type PortalBranding = {
  /** Page language for the built-in words (English, French, Swahili, Twi, Hausa). */
  language?: string;
  template: string;
  accent: string;
  page: string;
  header: string;
  ink: string;
  corner: "" | "square" | "rounded" | "round";
  businessName: string;
  font: string;
  logoText: string;
  logoImage: string;
  logoSize: number | null;
  backgroundImage: string;
  tagline: string;
  welcomeTitle: string;
  welcomeMessage: string;
  loginButtonText: string;
  announcement: string;
  footerText: string;
  supportPhone: string;
  whatsapp: string;
  /** The WhatsApp number with its country code, worked out by the server. */
  whatsappIntl?: string;
  email: string;
  address: string;
  website: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  showSupport: boolean;
  showPoweredBy: boolean;
  /** Own "Powered by …" name, used when the HotspotPro line is hidden (Pro only). */
  poweredByName?: string;
  allowOnlinePurchases: boolean;
  showReseller: boolean;
  // Customer Experience and Ads & Free Trial.
  showPackages?: boolean;
  showDevices?: boolean;
  showTime?: boolean;
  showMac?: boolean;
  buyForDevice?: boolean;
  askPhone?: "off" | "optional" | "required";
  /** Where printed vouchers are sold. */
  voucherPlace?: string;
  showFeedback?: boolean;
  advert?: { text: string; image: string } | null;
  /** The business's own adverts for this router (Settings → Adverts). */
  adverts?: { id: string; text: string; image: string }[];
  /** The owner's words on the "go online" button after login, and where it goes. */
  browseText?: string;
  browseUrl?: string;
};

export const DEFAULT_TAGLINE = "Fast. Secure. Reliable Internet";
export const DEFAULT_WELCOME_TITLE = "Welcome!";
export const DEFAULT_WELCOME_MESSAGE = "Enter your voucher or buy internet access online.";
export const DEFAULT_LOGIN_BUTTON = "Log In";

/** Phone number for a tel: link (digits and a leading +). */
export function telHref(phone: string) {
  const clean = phone.replace(/[^\d+]/g, "");
  return clean ? `tel:${clean}` : "";
}

/** wa.me link: international digits only (a local 0XXXXXXXXX number becomes 233XXXXXXXXX). */
export function whatsappHref(phone: string, intl = "") {
  if (intl) return `https://wa.me/${intl}`;
  let digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 10) digits = `233${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

/** A web link with https:// added when missing; "" when it is not a usable link. */
export function webHref(value: string) {
  const v = value.trim();
  if (!v) return "";
  const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

/** A social handle or link turned into a full profile link. */
export function socialHref(kind: "facebook" | "instagram" | "tiktok", value: string) {
  const v = value.trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v) || v.includes(".")) return webHref(v);
  const handle = v.replace(/^@/, "");
  if (kind === "facebook") return `https://facebook.com/${handle}`;
  if (kind === "instagram") return `https://instagram.com/${handle}`;
  return `https://www.tiktok.com/@${handle}`;
}

type ConfigLike = {
  template: string;
  primaryColorOverride: string;
  secondaryColorOverride: string;
  headerColorOverride?: string;
  textColorOverride?: string;
  cornerStyle?: string;
  businessNameOverride: string;
  portalFont: string;
  logoText: string;
  logoImageDataUrl: string;
  logoSizePx: number | null;
  backgroundImageDataUrl: string;
  portalTagline?: string;
  welcomeTitle?: string;
  welcomeMessage?: string;
  loginButtonText?: string;
  announcementText?: string;
  footerText?: string;
  supportPhone?: string;
  whatsappNumber?: string;
  supportEmail?: string;
  businessAddress?: string;
  websiteUrl?: string;
  facebookUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  showSupportButton?: boolean;
  showPoweredBy?: boolean;
  poweredByName?: string;
  allowOnlinePurchases: boolean;
  showResellerApplication: boolean;
};

/** The dashboard's saved settings → branding (used by the live preview). */
export function brandingFromConfig(config: ConfigLike, fallbackName: string): PortalBranding {
  const corner = (config.cornerStyle ?? "").toLowerCase();
  return {
    template: config.template,
    accent: config.primaryColorOverride,
    page: config.secondaryColorOverride,
    header: config.headerColorOverride ?? "",
    ink: config.textColorOverride ?? "",
    corner: corner === "square" || corner === "rounded" || corner === "round" ? corner : "",
    businessName: config.businessNameOverride.trim() || fallbackName,
    font: config.portalFont,
    logoText: config.logoText,
    logoImage: config.logoImageDataUrl,
    logoSize: config.logoSizePx,
    backgroundImage: config.backgroundImageDataUrl,
    tagline: config.portalTagline ?? "",
    welcomeTitle: config.welcomeTitle ?? "",
    welcomeMessage: config.welcomeMessage ?? "",
    loginButtonText: config.loginButtonText ?? "",
    announcement: config.announcementText ?? "",
    footerText: config.footerText ?? "",
    supportPhone: config.supportPhone ?? "",
    whatsapp: config.whatsappNumber ?? "",
    email: config.supportEmail ?? "",
    address: config.businessAddress ?? "",
    website: config.websiteUrl ?? "",
    facebook: config.facebookUrl ?? "",
    instagram: config.instagramUrl ?? "",
    tiktok: config.tiktokUrl ?? "",
    showSupport: config.showSupportButton !== false,
    showPoweredBy: config.showPoweredBy !== false,
    poweredByName: config.showPoweredBy === false ? (config.poweredByName ?? "").trim().slice(0, 60) : "",
    allowOnlinePurchases: config.allowOnlinePurchases,
    showReseller: config.showResellerApplication,
  };
}
