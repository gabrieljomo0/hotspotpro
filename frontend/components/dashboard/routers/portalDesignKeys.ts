// The settings on a router's Captive Portal tab: what "Copy this design to other routers" copies.
// A one-time copy into the routers you pick; each router keeps its own settings afterwards.

import type { CaptivePortalConfig } from "../shared/types";

export const PORTAL_KEYS = [
  "template", "primaryColorOverride", "secondaryColorOverride", "logoSizePx", "portalFont", "portalLanguage",
  "portalNameFrom", "businessNameOverride", "logoText", "logoImageDataUrl", "backgroundImageDataUrl",
  "headerColorOverride", "textColorOverride", "cornerStyle", "portalTagline", "welcomeTitle", "welcomeMessage",
  "loginButtonText", "announcementText", "footerText", "supportPhone", "whatsappNumber", "supportEmail",
  "businessAddress", "websiteUrl", "facebookUrl", "instagramUrl", "tiktokUrl", "showSupportButton", "showPoweredBy", "poweredByName",
  "authMethod",
  "showPackages", "showPackageDeviceLimits", "showDeviceMac", "showFeedbackButton", "allowOnlinePurchases",
  "showPackageTime", "buyForOtherDevice", "redirectUrlAfterLogin", "phoneCollectionOnActivation",
  "physicalVoucherLocation", "showBuyOnlineVouchers", "showResellerApplication",
  "successBrowseText", "successShowDetails", "successShowLogout", "successAutoCloseSeconds",
  // Ads and the Free Trial button show on the customer's login page, so they sit with the portal (and its preview).
  "adsEnabled", "adText", "adImageDataUrl",
  "freeTrialEnabled", "freeTrialButtonText", "freeTrialsPerDevice", "freeTrialMode",
  "freeTrialButtonPosition", "freeTrialCooldownEnabled", "freeTrialBlockMessage",
] as const satisfies readonly (keyof CaptivePortalConfig)[];
