// The HTML files a MikroTik hotspot serves from its own login folder.
// Like SopraEnt / Apaka: customers dial the voucher ON the router (POST to /login).
// Cloud mode → MikroTik asks HotspotPro RADIUS; local mode → /ip hotspot user.
// The website /portal is only for buying packages — optional link on the login page.
// Never serve MikroTik's factory skin. MikroTik replaces $(...) before the phone sees the page.

import { findRouterByToken, portalOrigin, publicOrigin, routerForToken } from "./provision";
import { getState, currentPoweredByOverride, currentTenantIsPro } from "./store";
import { loginDnsFromName, optionalRos } from "./routeros";
import { adsOn } from "./portalAds";
import { SITE_ADDRESS } from "./siteAddress";
import { lockedContact, portalContact } from "./supportContact";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

export const HOTSPOT_PAGES = ["login.html", "rlogin.html", "alogin.html", "error.html", "logout.html", "redirect.html", "status.html", "locked.html"] as const;
export type HotspotPage = (typeof HOTSPOT_PAGES)[number];

type PortalLook = {
  pin: boolean;
  title: string;
  button: string;
  page: string;
  /** Words on the login button ("Log In", "Connect", …). */
  loginText: string;
  /** The main button on the Login successful page and where it goes. */
  browseText: string;
  browseUrl: string;
  /** Voucher, time and data rows plus the button to the voucher details page. */
  showDetails: boolean;
  showLogout: boolean;
  /** Seconds before the Login successful page moves on by itself; 0 = stays. */
  autoClose: number;
};

/** Text the owner typed, safe inside a router page ($(…) is a MikroTik variable there). */
function routerText(value: unknown, fallback: string, limit = 24) {
  return plainText(typeof value === "string" ? value.replace(/[$\\`]/g, "") : value, fallback, limit);
}

/** The owner's "after login" web address, or Google. */
function browseUrlOf(value: unknown): string {
  const v = typeof value === "string" ? value.trim() : "";
  return /^https?:\/\/[^\s"'<>\\$`]{1,200}$/i.test(v) ? v : SUCCESS_URL;
}

function hexColor(value: unknown, fallback: string) {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) return fallback;
  // Migrate old black/white theme colours to the blue/white defaults.
  const lower = value.toLowerCase();
  if (lower === "#1a1a1a" || lower === "#111111" || lower === "#000000") return fallback;
  return value;
}

function plainText(value: unknown, fallback: string, limit = 48) {
  const text = typeof value === "string" ? value.replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim().slice(0, limit) : "";
  return text || fallback;
}

/** Accent and page colours of each captive portal template (kept in step with frontend lib/portalThemes.ts). */
const TEMPLATE_COLORS: Record<string, { button: string; page: string }> = {
  Classic: { button: "#2563eb", page: "#eff6ff" },
  Dark: { button: "#10b981", page: "#0b0f0e" },
  "Ocean Blue": { button: "#0284c7", page: "#e0f2fe" },
  Sunset: { button: "#ea580c", page: "#fde68a" },
  "Midnight Glass": { button: "#38bdf8", page: "#0f172a" },
  Aurora: { button: "#7c3aed", page: "#ede9fe" },
  "Minimal Mono": { button: "#0a0a0a", page: "#fafafa" },
  "Emerald Fresh": { button: "#059669", page: "#ecfdf5" },
  "Royal Gold": { button: "#b8860b", page: "#18181b" },
  "Coral Pop": { button: "#ff6b6b", page: "#fff1eb" },
  Kente: { button: "#0b7a3b", page: "#fdf6e3" },
  "Neon Night": { button: "#84cc16", page: "#050505" },
  "Cafe Latte": { button: "#8b5e3c", page: "#f5ebe0" },
  Skyline: { button: "#1d4ed8", page: "#dbeafe" },
};

/** The captive portal settings saved for this router's site, as they are. */
export function portalConfigFor(token: string | null, routerIp: string | null): Record<string, unknown> {
  const configs = getState("captivePortalConfigs")?.value as Record<string, Record<string, unknown>> | undefined;
  const routers = getState("routers")?.value;
  const rows = Array.isArray(routers) ? (routers as { ip?: string; siteId?: string | null; provisioningToken?: string }[]) : [];
  const router = (token && rows.find((r) => r?.provisioningToken === token)) || (routerIp && rows.find((r) => r?.ip === routerIp)) || null;
  return configs?.[router?.siteId || router?.ip || ""] ?? {};
}

/** Which name heads the login page (Captive Portal -> Design). Nothing chosen: the typed name, else the router's. */
export const PORTAL_NAMES = ["router", "site", "business", "dns", "own"];
function nameOnPortal(config: Record<string, unknown>, router: { name?: string; siteId?: string | null; dnsName?: string } | null): string {
  const own = plainText(router?.name?.split(" (")[0], "WiFi");
  switch (config.portalNameFrom) {
    case "router": return own;
    case "site": {
      const sites = getState("businessLocations")?.value;
      return plainText((Array.isArray(sites) ? (sites as { id?: string; name?: string }[]) : []).find((s) => s?.id && s.id === router?.siteId)?.name, own);
    }
    case "business": return plainText((getState("branding")?.value as { businessName?: string } | undefined)?.businessName, own);
    case "dns": return loginDnsFromName(router?.name ?? "", router?.dnsName).slice(0, 48);
    default: return plainText(config.businessNameOverride || config.logoText, plainText(router?.name, "WiFi"));
  }
}

/** The captive portal design saved for this router's site. */
export function portalDesign(token: string | null, routerIp: string | null) {
  const configs = getState("captivePortalConfigs")?.value as Record<string, Record<string, unknown>> | undefined;
  const routers = getState("routers")?.value;
  const rows = Array.isArray(routers) ? (routers as { ip?: string; siteId?: string | null; name?: string; dnsName?: string; provisioningToken?: string }[]) : [];
  const router = (token && rows.find((r) => r?.provisioningToken === token)) || (routerIp && rows.find((r) => r?.ip === routerIp)) || null;
  const key = router?.siteId || router?.ip || "";
  const own = key && configs ? configs[key] : undefined;
  const config = own ?? {};
  const template = typeof config.template === "string" && TEMPLATE_COLORS[config.template] ? config.template : "Classic";
  const font = typeof config.portalFont === "string" && /^[A-Za-z0-9 ]{1,40}$/.test(config.portalFont) ? config.portalFont : "";
  const color = (value: unknown, stock = "") => {
    const v = typeof value === "string" ? value.trim() : "";
    return /^#[0-9a-fA-F]{6}$/.test(v) && v.toLowerCase() !== stock ? v : "";
  };
  // Free text shown by React on the portal (escaped there); only control characters and angle brackets go.
  const words = (value: unknown, limit: number) =>
    typeof value === "string" ? value.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit) : "";
  const image = (value: unknown) =>
    typeof value === "string" && value.length <= 1_500_000 && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : "";
  const corner = typeof config.cornerStyle === "string" && ["square", "rounded", "round"].includes(config.cornerStyle) ? config.cornerStyle : "";
  const size = Number(config.logoSizePx);
  return {
    template,
    // The stock default blue is not the owner's own colour.
    accent: color(config.primaryColorOverride, "#2563eb"),
    page: color(config.secondaryColorOverride, "#eff6ff"),
    header: color(config.headerColorOverride),
    ink: color(config.textColorOverride),
    corner,
    businessName: !PORTAL_NAMES.includes(String(config.portalNameFrom)) || config.portalNameFrom === "own" ? words(config.businessNameOverride, 48) || nameOnPortal(config, router) : nameOnPortal(config, router),
    font,
    logoText: words(config.logoText, 4),
    logoImage: image(config.logoImageDataUrl),
    logoSize: Number.isFinite(size) && size >= 40 && size <= 120 ? Math.round(size) : null,
    backgroundImage: image(config.backgroundImageDataUrl),
    tagline: words(config.portalTagline, 80),
    welcomeTitle: words(config.welcomeTitle, 60),
    welcomeMessage: words(config.welcomeMessage, 200),
    loginButtonText: words(config.loginButtonText, 24),
    browseText: words(config.successBrowseText, 24),
    browseUrl: browseUrlOf(config.redirectUrlAfterLogin),
    announcement: words(config.announcementText, 160),
    footerText: words(config.footerText, 200),
    // supportPhone, whatsapp, whatsappIntl and email: this page's own, else the business's; empty when switched off.
    ...portalContact(config),
    address: words(config.businessAddress, 120),
    website: words(config.websiteUrl, 120),
    facebook: words(config.facebookUrl, 120),
    instagram: words(config.instagramUrl, 120),
    tiktok: words(config.tiktokUrl, 120),
    showSupport: config.showSupportButton !== false,
    // Only Pro businesses may hide it; everyone else always shows it, whatever was saved.
    // The super admin's choice for this business wins; otherwise only Pro businesses may hide it.
    showPoweredBy: currentPoweredByOverride() ? currentPoweredByOverride()!.show : config.showPoweredBy !== false || !currentTenantIsPro(),
    // A Pro business that hides it may show its own name ("Powered by Newtech Network").
    poweredByName: currentPoweredByOverride()
      ? (currentPoweredByOverride()!.show ? "" : words(currentPoweredByOverride()!.name, 60))
      : config.showPoweredBy === false && currentTenantIsPro() ? words(config.poweredByName, 60) : "",
    allowOnlinePurchases: config.allowOnlinePurchases !== false,
    showReseller: config.showResellerApplication !== false,
    // Captive Portal -> Customer Experience and Ads & Free Trial.
    showPackages: config.showPackages !== false,
    showDevices: config.showPackageDeviceLimits === true,
    showTime: config.showPackageTime !== false,
    showMac: config.showDeviceMac === true,
    buyForDevice: config.buyForOtherDevice !== false,
    askPhone: config.phoneCollectionOnActivation === "Required" ? "required" : config.phoneCollectionOnActivation === "Optional" ? "optional" : "off",
    voucherPlace: words(config.physicalVoucherLocation, 200),
    showFeedback: config.showFeedbackButton === true,
    advert: config.adsEnabled === true && (words(config.adText, 160) || image(config.adImageDataUrl)) ? { text: words(config.adText, 160), image: image(config.adImageDataUrl) } : null,
    // Settings -> Adverts: the business's own, on this router. They come after the one above.
    adverts: adsOn(router?.ip ?? routerIp).map((a) => ({ id: a.id, text: words(a.text, 160), image: image(a.image) })),
    // Page language for the portal's built-in words (the owner's own text is shown as typed).
    language: ["English", "French", "Swahili", "Twi", "Hausa"].includes(String(config.portalLanguage)) ? String(config.portalLanguage) : "English",
  };
}

/** Colors, title and login boxes saved on the captive portal page for this router. */
export function portalLook(token: string): PortalLook {
  const configs = getState("captivePortalConfigs")?.value as Record<string, Record<string, unknown>> | undefined;
  const router = findRouterByToken(token) as { ip?: string; siteId?: string | null; name?: string; dnsName?: string } | null;
  const key = router?.siteId || router?.ip || "";
  const own = key && configs ? configs[key] : undefined;
  const config = own ?? {};
  return {
    pin: config.authMethod === "PIN Only",
    title: nameOnPortal(config, router),
    // The template's colours, unless the owner set their own on the Design tab.
    button: hexColor(String(config.primaryColorOverride ?? "").toLowerCase() === "#2563eb" ? "" : config.primaryColorOverride, TEMPLATE_COLORS[String(config.template)]?.button ?? "#2563eb"),
    page: hexColor(String(config.secondaryColorOverride ?? "").toLowerCase() === "#eff6ff" ? "" : config.secondaryColorOverride, TEMPLATE_COLORS[String(config.template)]?.page ?? "#eff6ff"),
    loginText: routerText(config.loginButtonText, "Connect"),
    browseText: routerText(config.successBrowseText, "Go online"),
    browseUrl: browseUrlOf(config.redirectUrlAfterLogin),
    showDetails: config.successShowDetails !== false,
    showLogout: config.successShowLogout === true,
    autoClose: [3, 5, 10, 15].includes(Number(config.successAutoCloseSeconds)) ? Number(config.successAutoCloseSeconds) : 0,
  };
}

/** One voucher box, or username and password, from the captive portal setting for this router. */
export function voucherOnlyLogin(token: string): boolean {
  return portalLook(token).pin;
}

/** Unique marker so we never treat MikroTik factory HTML or the old mini login as "ours". */
export const PORTAL_MARKER = "HotspotPro designed-portal";

/** Delete a page only when it is not ours: our page stays in place until the new copy lands over it. */
export function removeForeignPageRos(file: string): string {
  return `:do { :local hpOld ""; :do { :set hpOld [/file get [find where name="${file}"] contents] } on-error={ }; :if ([:typeof [:find $hpOld "${PORTAL_MARKER}"]] != "num") do={ /file remove [find where name="${file}"] } } on-error={ }`;
}

/** Delete MikroTik factory portal files that lack our marker so phones cannot open the default skin.
 * Only wipe a folder when HotspotPro login.html already exists in the other path — never leave both empty (WinBox/phones show "not found"). */
export function removeFactoryPortalRos(): string {
  const wipe = (dir: string, other: string) =>
    `:local hpChk ""; :local hpOther ""; :do { :set hpChk [/file get [find where name="${dir}/login.html"] contents] } on-error={ }; :do { :set hpOther [/file get [find where name="${other}/login.html"] contents] } on-error={ }; :if ([:len [/file find where name="${dir}/login.html"]] > 0 && [:typeof [:find $hpChk "${PORTAL_MARKER}"]] != "num" && [:typeof [:find $hpOther "${PORTAL_MARKER}"]] = "num") do={ :foreach hpPg in={"login.html";"rlogin.html";"alogin.html";"error.html";"logout.html";"redirect.html";"status.html";"md5.js"} do={ :do { /file remove [find where name=("${dir}/" . $hpPg)] } on-error={ } } }`;
  return `${wipe("flash/hotspot", "hotspot")}; ${wipe("hotspot", "flash/hotspot")}`;
}

/** Prefer flash/hotspot only when that login.html is HotspotPro's — file existence alone can be factory HTML. */
export function pickHtmlDirectoryRos(): string {
  return `:local hpDir "hotspot"; :local hpFlash ""; :local hpHot ""; :do { :set hpFlash [/file get [find where name="flash/hotspot/login.html"] contents] } on-error={ }; :do { :set hpHot [/file get [find where name="hotspot/login.html"] contents] } on-error={ }; :if ([:typeof [:find $hpFlash "${PORTAL_MARKER}"]] = "num") do={ :set hpDir "flash/hotspot" } else={ :if ([:typeof [:find $hpHot "${PORTAL_MARKER}"]] = "num") do={ :set hpDir "hotspot" } }`;
}

/**
 * Point hotspotpro at HotspotPro login.html only — never MikroTik factory skin.
 * Also stamps WinBox comments and forces the HTTP login page (voucher form) for
 * the system captive-portal sheet.
 */
/**
 * An Existing Router keeps its own hotspot servers running, but they open the HotspotPro login page too:
 * every other server profile is pointed at our page folder (only once our page is really on the router),
 * and HTTP PAP is added to the ways it lets people log in, because the site portal logs in with it.
 * The old folder is written in the router log. Runs after pickHtmlDirectoryRos (uses its locals).
 */
function adoptOtherProfilesRos(): string {
  const ours = `[:typeof [:find $hpFlash "${PORTAL_MARKER}"]] = "num" || [:typeof [:find $hpHot "${PORTAL_MARKER}"]] = "num"`;
  const folder = `:do { :local hpOld [/ip hotspot profile get $hpP html-directory]; :if ($hpOld != $hpDir) do={ /ip hotspot profile set $hpP html-directory=$hpDir; :log info ("HotspotPro: hotspot profile " . [/ip hotspot profile get $hpP name] . " now opens the HotspotPro login page (its folder was " . $hpOld . ")") } } on-error={ :log warning "HotspotPro: could not set the login page on another hotspot profile" }`;
  const pap = `:do { :local hpBy ""; :foreach hpM in=[/ip hotspot profile get $hpP login-by] do={ :set hpBy ($hpBy . $hpM . ",") }; :if ([:typeof [:find $hpBy "http-pap"]] != "num") do={ /ip hotspot profile set $hpP login-by=($hpBy . "http-pap") } } on-error={ :log warning "HotspotPro: could not allow HTTP PAP on another hotspot profile" }`;
  return `:if (${ours}) do={ :foreach hpP in=[/ip hotspot profile find where name!="hotspotpro"] do={ ${folder}; ${pap} }; ${optionalRos(`/ip hotspot profile set [find where name!="hotspotpro"] html-directory-override=$hpHtmlDir`, ["hpHtmlDir"])} }`;
}

export function applyHtmlDirectoryRos(keepOtherServers = false): string {
  return [
    ...(keepOtherServers ? [] : [removeFactoryPortalRos()]),
    pickHtmlDirectoryRos(),
    // One property per set: RouterOS drops the whole set if any one is unknown, and html-directory is
    // what makes phones see the HotspotPro page instead of MikroTik's.
    `:do { /ip hotspot profile set [find where name=hotspotpro] html-directory=$hpDir } on-error={ :log warning "HotspotPro: hotspot profile rejected html-directory" }`,
    // html-directory-override does not exist on older RouterOS. Parsed at run time (optionalRos) so a
    // router without it skips just this command; the folder is handed over in a global.
    `:global hpHtmlDir; :set hpHtmlDir $hpDir`,
    optionalRos(`/ip hotspot profile set [find where name=hotspotpro] html-directory-override=$hpHtmlDir`, ["hpHtmlDir"]),
    // Only our server may answer — other servers still serve MikroTik defaults.
    // An Existing Router keeps its own hotspot servers running, with our login page on them.
    ...(keepOtherServers ? [adoptOtherProfilesRos()] : [`:do { /ip hotspot disable [find where name!="hotspotpro"] } on-error={ }`]),
    `:do { /ip hotspot set [find where name=hotspotpro] disabled=no } on-error={ }`,
    `:do { /ip hotspot enable [find where name=hotspotpro] } on-error={ }`,
  ].join("; ");
}

/** Also carries the website's address: when that changes, every router fetches its pages again and links to the new one. */
export function loginPageStamp(token: string): string {
  const look = portalLook(token);
  const raw = `${look.pin ? "pin" : "user"}|${look.title}|${look.button}|${look.page}|${look.loginText}|${look.browseText}|${look.browseUrl}|${look.showDetails}|${look.showLogout}|${look.autoClose}|site-autologin-pap|${portalOrigin(SITE_ADDRESS)}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) hash = (hash * 33 + raw.charCodeAt(i)) >>> 0;
  // Bump prefix whenever the install/detect marker or login HTML shape changes so routers re-download pages.
  return `v35-${hash.toString(16)}`;
}

/** Text written into every HotspotPro page (except locked.html) and searched for by the check-in. */
export function stampComment(token: string): string {
  return `hp-stamp:${loginPageStamp(token)}`;
}

/** Files the login page needs beside it: the stylesheet (in the business's colours) and the CHAP helper. */
export function hotspotAsset(file: string, token = ""): Response | null {
  if (file === "md5.js") {
    return new Response(`${MD5_JS}\n`, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" } });
  }
  if (file === "hotspotpro.css") {
    return new Response(`${SIGNIN_CSS(portalLook(token))}\n`, { headers: { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return null;
}

// hexMD5 is the name MikroTik's hotspot skin calls. Checked against Node's MD5.
const MD5_JS = `function hexMD5(s){function add(x,y){return(x+y)|0}function rol(n,c){return(n<<c)|(n>>>(32-c))}function cmn(q,a,b,x,s,t){a=add(add(a,q),add(x,t));return add(rol(a,s),b)}function ff(a,b,c,d,x,s,t){return cmn((b&c)|(~b&d),a,b,x,s,t)}function gg(a,b,c,d,x,s,t){return cmn((b&d)|(c&~d),a,b,x,s,t)}function hh(a,b,c,d,x,s,t){return cmn(b^c^d,a,b,x,s,t)}function ii(a,b,c,d,x,s,t){return cmn(c^(b|~d),a,b,x,s,t)}var n=s.length,words=[],i;for(i=0;i<n;i++)words[i>>2]=(words[i>>2]||0)|(s.charCodeAt(i)<<((i%4)*8));words[n>>2]=(words[n>>2]||0)|(128<<((n%4)*8));words[(((n+8)>>6)<<4)+14]=n*8;var a=1732584193,b=-271733879,c=-1732584194,d=271733878;for(i=0;i<words.length;i+=16){var oa=a,ob=b,oc=c,od=d,w=function(k){return words[i+k]||0};a=ff(a,b,c,d,w(0),7,-680876936);d=ff(d,a,b,c,w(1),12,-389564586);c=ff(c,d,a,b,w(2),17,606105819);b=ff(b,c,d,a,w(3),22,-1044525330);a=ff(a,b,c,d,w(4),7,-176418897);d=ff(d,a,b,c,w(5),12,1200080426);c=ff(c,d,a,b,w(6),17,-1473231341);b=ff(b,c,d,a,w(7),22,-45705983);a=ff(a,b,c,d,w(8),7,1770035416);d=ff(d,a,b,c,w(9),12,-1958414417);c=ff(c,d,a,b,w(10),17,-42063);b=ff(b,c,d,a,w(11),22,-1990404162);a=ff(a,b,c,d,w(12),7,1804603682);d=ff(d,a,b,c,w(13),12,-40341101);c=ff(c,d,a,b,w(14),17,-1502002290);b=ff(b,c,d,a,w(15),22,1236535329);a=gg(a,b,c,d,w(1),5,-165796510);d=gg(d,a,b,c,w(6),9,-1069501632);c=gg(c,d,a,b,w(11),14,643717713);b=gg(b,c,d,a,w(0),20,-373897302);a=gg(a,b,c,d,w(5),5,-701558691);d=gg(d,a,b,c,w(10),9,38016083);c=gg(c,d,a,b,w(15),14,-660478335);b=gg(b,c,d,a,w(4),20,-405537848);a=gg(a,b,c,d,w(9),5,568446438);d=gg(d,a,b,c,w(14),9,-1019803690);c=gg(c,d,a,b,w(3),14,-187363961);b=gg(b,c,d,a,w(8),20,1163531501);a=gg(a,b,c,d,w(13),5,-1444681467);d=gg(d,a,b,c,w(2),9,-51403784);c=gg(c,d,a,b,w(7),14,1735328473);b=gg(b,c,d,a,w(12),20,-1926607734);a=hh(a,b,c,d,w(5),4,-378558);d=hh(d,a,b,c,w(8),11,-2022574463);c=hh(c,d,a,b,w(11),16,1839030562);b=hh(b,c,d,a,w(14),23,-35309556);a=hh(a,b,c,d,w(1),4,-1530992060);d=hh(d,a,b,c,w(4),11,1272893353);c=hh(c,d,a,b,w(7),16,-155497632);b=hh(b,c,d,a,w(10),23,-1094730640);a=hh(a,b,c,d,w(13),4,681279174);d=hh(d,a,b,c,w(0),11,-358537222);c=hh(c,d,a,b,w(3),16,-722521979);b=hh(b,c,d,a,w(6),23,76029189);a=hh(a,b,c,d,w(9),4,-640364487);d=hh(d,a,b,c,w(12),11,-421815835);c=hh(c,d,a,b,w(15),16,530742520);b=hh(b,c,d,a,w(2),23,-995338651);a=ii(a,b,c,d,w(0),6,-198630844);d=ii(d,a,b,c,w(7),10,1126891415);c=ii(c,d,a,b,w(14),15,-1416354905);b=ii(b,c,d,a,w(5),21,-57434055);a=ii(a,b,c,d,w(12),6,1700485571);d=ii(d,a,b,c,w(3),10,-1894986606);c=ii(c,d,a,b,w(10),15,-1051523);b=ii(b,c,d,a,w(1),21,-2054922799);a=ii(a,b,c,d,w(8),6,1873313359);d=ii(d,a,b,c,w(15),10,-30611744);c=ii(c,d,a,b,w(6),15,-1560198380);b=ii(b,c,d,a,w(13),21,1309151649);a=ii(a,b,c,d,w(4),6,-145523070);d=ii(d,a,b,c,w(11),10,-1120210379);c=ii(c,d,a,b,w(2),15,718787259);b=ii(b,c,d,a,w(9),21,-343485551);a=add(a,oa);b=add(b,ob);c=add(c,oc);d=add(d,od)}function rhex(v){var h="",j;for(j=0;j<4;j++)h+=((v>>>(j*8)&255)+256).toString(16).slice(1);return h}return rhex(a)+rhex(b)+rhex(c)+rhex(d)}`;

const SUCCESS_URL = "https://www.google.com/";

/**
 * On-router voucher dial (Apaka / SopraEnt style).
 * Posts username/password to MikroTik $(link-login-only) → local users or cloud RADIUS.
 * "Buy a package" opens the website portal; it is not required for dialing.
 */
/**
 * Site portal Connect hands the voucher back to this page: the portal opens
 * http://<router>/login#hpu=<user>&hpp=<pass>. The part after # stays on the phone (never sent), and
 * this script fills the form and submits it to the router at once. The hotspot always serves its own
 * login page; an extra page in the folder (the old hp-go.html) got the router's "404 Not Found".
 * Plain HTTP PAP like hp-go.html did (the CHAP fields are removed, the password is not hashed): a
 * CHAP-hashed login was refused and the phone bounced back to the portal. After login: Google.
 */
const AUTO_LOGIN_SCRIPT = `<script>(function(){var h=location.hash||"";if(h.indexOf("hpu=")<0)return;var q={};h.replace(/^#/,"").split("&").forEach(function(p){var i=p.indexOf("=");if(i>0){try{q[p.slice(0,i)]=decodeURIComponent(p.slice(i+1))}catch(e){}}});if(!q.hpu)return;function go(){var f=document.forms.login;if(!f)return;["chap-id","chap-challenge"].forEach(function(n){var x=f.elements[n];if(x&&x.parentNode)x.parentNode.removeChild(x)});f.username.value=q.hpu;if(f.password)f.password.value=q.hpp||q.hpu;if(f.dst)f.dst.value="https://www.google.com/";try{history.replaceState(null,"",location.pathname)}catch(e){}f.submit()}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",go);else go()})();</script>`;

/** The on-router voucher form, which also finishes a site-portal Connect (see AUTO_LOGIN_SCRIPT). */
function onRouterLoginForm(buyUrl: string, look: PortalLook, title: string, errorHint = ""): string {
  return onRouterLoginFormBase(buyUrl, look, title, errorHint).replace("</body>", `${AUTO_LOGIN_SCRIPT}</body>`);
}

const WIFI_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.86a10 10 0 0 1 14 0"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/></svg>`;

/** The look of the HotspotPro sign-in page, in the business's own button colour. */
function SIGNIN_CSS(look: PortalLook): string {
  return `body{margin:0;background:${look.page};color:#1a1a1a;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:450px;box-sizing:border-box;margin:16px auto;background:#fff;border-radius:28px;padding:40px 24px;box-shadow:0 1px 3px rgba(0,0,0,.08)}.brand{display:flex;align-items:center;justify-content:center;gap:8px;font-size:16px}.logo{display:inline-flex;width:40px;height:40px;border-radius:12px;align-items:center;justify-content:center;background:${look.button};color:#fff}h1{margin:28px 0 0;text-align:center;font-size:30px;font-weight:400;letter-spacing:-.01em}.sub{margin:12px 0 0;text-align:center;color:#525252;font-size:16px;line-height:1.5}.err{margin:20px 0 0;color:#b42318;background:#fef3f2;border:1px solid #fecdca;border-radius:12px;padding:10px 12px;font-weight:600;font-size:14px}form{margin:28px 0 0;padding:0;border:0;border-radius:0;background:none}p{color:#525252}.f{position:relative;margin-top:20px}.f input{display:block;margin:0;width:100%;box-sizing:border-box;height:56px;border:1px solid #d4d4d4;border-radius:6px;padding:0 16px;font-size:16px;background:#fff;color:#1a1a1a;outline:none}.f input:focus{border-color:#1a1a1a;box-shadow:0 0 0 1px #1a1a1a}.f label{position:absolute;left:12px;top:28px;transform:translateY(-50%);background:#fff;padding:0 4px;color:#737373;font-size:16px;pointer-events:none;transition:all .15s}.f input:focus+label,.f input:not(:placeholder-shown)+label{top:0;font-size:12px;color:#1a1a1a}button{display:block;width:100%;margin-top:24px;border:0;border-radius:999px;background:${look.button};color:#fff;padding:14px;font-size:16px;font-weight:600;cursor:pointer}.or{display:flex;align-items:center;gap:12px;margin-top:20px;color:#737373;font-size:12px}.or span{flex:1;height:1px;background:#e6e6e6}a.buy{display:block;margin-top:16px;text-align:center;border:1px solid #d4d4d4;border-radius:999px;padding:13px;color:#1a1a1a;font-weight:600;text-decoration:none}@media(max-width:480px){main{margin:0;border-radius:0;min-height:100vh;padding:40px 24px}}`;
}

/**
 * Keep this page under 4096 bytes: older RouterOS cannot read a bigger file back, so the check-in could
 * not see that the page is ours and would download it again every time. The styles are in hotspotpro.css beside it.
 */
function onRouterLoginFormBase(buyUrl: string, look: PortalLook, title: string, errorHint = ""): string {
  const mark = `<!-- ${PORTAL_MARKER} -->`;
  const safeBuy = buyUrl.replace(/"/g, "");
  const pin = look.pin;
  // Same boxes as the HotspotPro sign-in page: the field name inside, moving onto the border while typing.
  const fields = pin
    ? `<div class="f"><input name="username" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" required placeholder=" "><label>Voucher code</label></div><input type="hidden" name="password" value="">`
    : `<div class="f"><input name="username" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" required placeholder=" "><label>Username</label></div><div class="f"><input name="password" type="password" autocomplete="current-password" required placeholder=" "><label>Password</label></div>`;
  const err = errorHint
    ? `<p class="err">${errorHint}</p>`
    : "";
  // PAP always works for plain forms; CHAP when chap-id is present (md5.js).
  return `<!DOCTYPE html><html>${mark}<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="pragma" content="no-cache"><title>${title}</title><link rel="stylesheet" href="hotspotpro.css"><script src="md5.js"></script><script>function doLogin(){var f=document.forms.login;if(!f)return true;var u=f.username,p=f.password;if(p&&!p.value&&u&&u.value)p.value=u.value;var chapId=f['chap-id'],chapCh=f['chap-challenge'];if(chapId&&chapId.value&&chapCh&&chapCh.value&&typeof hexMD5==='function'){var h=document.createElement('input');h.type='hidden';h.name='password';h.value=hexMD5(chapId.value+p.value+chapCh.value);p.parentNode.removeChild(p);f.appendChild(h)}return true}</script></head><body><main><div class="brand"><span class="logo">${WIFI_SVG}</span><b>${title}</b></div><h1>Welcome!</h1><p class="sub">Enter your voucher to get online.</p>${err}<form name="login" method="post" action="$(link-login-only)" onsubmit="return doLogin()"><input type="hidden" name="dst" value="$(link-orig-esc)"><input type="hidden" name="popup" value="false"><input type="hidden" name="chap-id" value="$(chap-id)"><input type="hidden" name="chap-challenge" value="$(chap-challenge)">${fields}<button type="submit">${look.loginText}</button></form><div class="or"><span></span>or<span></span></div><a class="buy" href="${safeBuy}">Buy a package</a></main></body></html>\n`;
}

/**
 * Online: the site portal at once. The redirect is the first thing in <head> (script, plus a 0s meta
 * refresh without JavaScript), so phones go straight to the website /portal with nothing in between.
 * When the router has no internet it switches the hotspot to its "-offline" page folder (see
 * offlinePortal.ts), whose login page is the plain on-router voucher form, so customers can still
 * dial a voucher. The form also stays here, hidden, as a last resort for a browser that follows neither.
 */
function sitePortalFirst(portalUrl: string, look: PortalLook, title: string, hint = ""): string {
  const url = portalUrl.replace(/["<>\\]/g, "");
  // Not when the address carries a voucher from site Connect (#hpu=…): then the form logs in instead.
  // Not when the router just refused a login ($(error) is set by the router): the phone stays on the
  // router form and sees why, instead of bouncing back to the portal with no explanation.
  const go = `<script>var hpErr="$(error)";if(hpErr.indexOf("$(")===0)hpErr="";if(!hpErr&&(location.hash||"").indexOf("hpu=")<0){document.documentElement.style.cssText="display:none";location.replace("${url}")}</script><noscript><meta http-equiv="refresh" content="0;url=${url}"></noscript>`;
  const showErr = `<script>if(hpErr){var m=document.querySelector("main");if(m){m.style.display="block";var p=document.createElement("p");p.className="err";p.textContent=hpErr;m.insertBefore(p,m.querySelector("form"))}}</script>`;
  return onRouterLoginForm(portalUrl, look, title, hint)
    .replace("<head>", `<head>${go}`)
    .replace("<body><main>", `<body><main style="display:none">`)
    .replace("</body>", `${showErr}</body>`);
}

/**
 * After a successful login (alogin.html) and when a logged-in phone opens the router (status.html).
 * The router fills in its own numbers ($(session-time-left), $(remain-bytes-total)); empty ones are
 * hidden. Then the phone goes to the website's "You're connected" page with the voucher's full details:
 * the code travels after # so it never reaches a server log. Without internet the router page stays.
 */
function connectedPage(look: PortalLook, title: string, statusUrl: string, justLoggedIn: boolean): string {
  const mark = `<!-- ${PORTAL_MARKER} -->`;
  const url = statusUrl.replace(/["<>\\]/g, "");
  const browse = look.browseUrl;
  // Right after logging in: go online by itself after a few seconds (if the owner turned that on),
  // otherwise open the voucher details page (if shown). The status page (opened later) never moves on.
  let go = "";
  let note = "";
  if (justLoggedIn && look.autoClose > 0) {
    go = `<script>(function(){var n=${look.autoClose},e=document.getElementById("left");var t=setInterval(function(){n--;if(e)e.textContent=n;if(n<=0){clearInterval(t);location.replace("${browse}")}},1000)})()</script>`;
    note = `<p class="small">Going online in <b id="left">${look.autoClose}</b> s…</p>`;
  } else if (justLoggedIn && look.showDetails) {
    go = `<script>setTimeout(function(){var u="$(username)";if(u&&u.indexOf("$(")!==0)location.replace("${url}#u="+encodeURIComponent(u)+"&m=$(mac)")},1500)</script>`;
    note = `<p class="small">Opening your voucher details…</p>`;
  }
  const hide = `<script>document.querySelectorAll("[data-v]").forEach(function(r){var v=(r.querySelector("b")||{}).textContent||"";if(!v.trim()||v.indexOf("$(")===0)r.style.display="none"});document.querySelectorAll(".card").forEach(function(c){if(!c.querySelector("[data-v]:not([style])"))c.style.display="none"});var u="$(username)";var a=document.getElementById("more");if(a&&u&&u.indexOf("$(")!==0)a.href="${url}#u="+encodeURIComponent(u)+"&m=$(mac)"</script>`;
  const details = look.showDetails
    ? `<div class="card"><div class="row" data-v><span>Voucher</span><b>$(username)</b></div><div class="row" data-v><span>Time left</span><b>$(session-time-left)</b></div><div class="row" data-v><span>Data left</span><b>$(remain-bytes-total)</b></div><div class="row" data-v><span>Online for</span><b>$(uptime)</b></div></div>`
    : "";
  const buttons =
    `<a class="btn" href="${browse}">${look.browseText}</a>` +
    (look.showDetails ? `<a id="more" class="btn alt" href="${url}">See my package, time and data left</a>` : "") +
    (look.showLogout ? `<a class="btn alt" href="$(link-logout)">Log out</a>` : "");
  return `<!DOCTYPE html><html>${mark}<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="pragma" content="no-cache"><title>${justLoggedIn ? "Login successful" : "You are online"}</title><link rel="stylesheet" href="hotspotpro.css"><style>.ok{margin-top:24px;background:#ecfdf3;border:1px solid #abefc6;color:#067647;border-radius:12px;padding:14px;font-weight:600;text-align:center}.card{border:1px solid #e6e6e6;border-radius:16px;padding:4px 16px;margin-top:16px}.row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #f4f4f4;font-size:14px}.row:last-child{border-bottom:0}.row span{color:#737373}a.btn{display:block;margin-top:12px;text-align:center;border-radius:999px;padding:13px;font-weight:600;text-decoration:none;background:${look.button};color:#fff}a.alt{background:#fff;color:#1a1a1a;border:1px solid #d4d4d4}p.small{font-size:12px;color:#737373;text-align:center;margin-top:12px}</style></head><body><main><div class="brand"><span class="logo">${WIFI_SVG}</span><b>${title}</b></div><div class="ok">Login successful! You are connected to the internet.</div>${details}${buttons}${note}</main>${hide}${go}</body></html>\n`;
}

function pageBody(page: HotspotPage, portal: string, look: PortalLook, offline = false): string {
  const title = look.title || "HotspotPro";
  const mark = `<!-- ${PORTAL_MARKER} -->`;
  const portalUrl = `${portal}&login=$(link-login-only)&mac=$(mac)&dst=${encodeURIComponent(SUCCESS_URL)}`;
  // The website page with the voucher details (what it gives, what is left, when it ends).
  const statusUrl = portal.replace("/portal?", "/portal/status?");
  switch (page) {
    case "login.html":
    case "rlogin.html":
      return offline ? onRouterLoginForm(portalUrl, look, title) : sitePortalFirst(portalUrl, look, title);
    case "alogin.html":
      return connectedPage(look, title, statusUrl, true);
    case "error.html":
      return onRouterLoginForm(portalUrl, look, title, "That voucher did not work. Check the code and try again.");
    case "logout.html":
      return offline
        ? onRouterLoginForm(portalUrl, look, title, "Signed out. Enter a voucher to connect again.")
        : sitePortalFirst(portalUrl, look, title, "Signed out. Enter a voucher to connect again.");
    case "redirect.html":
      return `<html>${mark}<head><meta http-equiv="refresh" content="0; url=${SUCCESS_URL}"><meta http-equiv="pragma" content="no-cache"></head><body><a href="${SUCCESS_URL}">Continue</a></body></html>\n`;
    case "status.html":
      return connectedPage(look, title, statusUrl, false);
    case "locked.html":
      return `<html>${mark}<head><meta http-equiv="pragma" content="no-cache"></head><body style="font-family:sans-serif;text-align:center;padding:48px"><h2>This network is locked</h2><p>Online access has not been paid. The operator must renew HotspotPro before anyone can get online.</p></body></html>\n`;
  }
}

const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What customers see on the Wi-Fi while the business's subscription has run out. */
export function lockedPage(token: string): string {
  const d = { ...portalDesign(token, null), ...lockedContact(portalConfigFor(token, null)) };
  const name = escapeHtml(d.businessName || "WiFi");
  const phone = d.supportPhone.replace(/[^0-9+]/g, "");
  const wa = d.whatsappIntl;
  const button = (href: string, bg: string, text: string) =>
    `<a href="${href}" style="display:block;margin-top:10px;padding:14px;border-radius:12px;background:${bg};color:#fff;text-decoration:none;font-weight:700">${text}</a>`;
  const contacts = [
    phone ? button(`tel:${phone}`, "#2563eb", `Call the administrator: ${escapeHtml(d.supportPhone)}`) : "",
    wa ? button(`https://wa.me/${wa}`, "#16a34a", `WhatsApp: ${escapeHtml(d.whatsapp)}`) : "",
    d.email ? `<p style="margin:12px 0 0;color:#475569">Email: ${escapeHtml(d.email)}</p>` : "",
  ].join("");
  return (
    `<html><!-- ${PORTAL_MARKER} locked --><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="pragma" content="no-cache"><title>${name} - Network unavailable</title></head>` +
    `<body style="margin:0;background:#f1f5f9;font-family:system-ui,sans-serif;color:#0f172a"><main style="max-width:420px;margin:0 auto;padding:48px 20px;text-align:center"><div style="background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px 22px">` +
    `<div style="width:56px;height:56px;margin:0 auto 14px;border-radius:50%;background:#fee2e2;color:#dc2626;font-size:30px;line-height:56px;font-weight:700">!</div>` +
    `<p style="margin:0;color:#64748b;font-size:14px">${name}</p><h1 style="margin:6px 0 10px;font-size:24px">Network unavailable</h1>` +
    `<p style="margin:0;color:#475569;line-height:1.5">This Wi-Fi network has been deactivated. Please contact the network administrator to restore service.</p>${contacts}</div></main></body></html>\n`
  );
}

export function hotspotHtml(page: string, request: Request, token: string): Response {
  if (!TOKEN.test(token) || !routerForToken(token)) return new Response("unknown\n", { status: 404 });
  if (!HOTSPOT_PAGES.includes(page as HotspotPage)) return new Response("unknown\n", { status: 404 });
  // Escaped MikroTik variables, so the router address survives as one query parameter.
  const portal = `${portalOrigin(publicOrigin(request))}/portal?rt=${token}`;
  // ?offline=1: the page set the router switches to when it has no internet (plain voucher form).
  const offline = new URL(request.url).searchParams.get("offline") === "1";
  let html = page === "locked.html" ? lockedPage(token) : pageBody(page as HotspotPage, portal, portalLook(token), offline);
  // The stamp lets the check-in see that the router already has THIS version of the pages (it is
  // stored in the file, so it survives reboots). locked.html never carries it, so unlocking refetches.
  if (page !== "locked.html") html = html.replace("<html>", `<html><!-- ${stampComment(token)} -->`);
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
