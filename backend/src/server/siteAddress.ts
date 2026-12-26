// The website people open. The old address keeps working (installed apps, printed links, routers set up before).
export const SITE_ADDRESS = "https://hotspotpro.jomolin.com";
export const OLD_SITE_ADDRESS = "https://hotspotpro-mu.vercel.app";

/** For links in emails and texts: the website, never the API's address. */
export const siteAddress = () => (process.env.HOTSPOTPRO_SITE_URL || process.env.HOTSPOTPRO_PORTAL_URL || SITE_ADDRESS).replace(/\/+$/, "");
