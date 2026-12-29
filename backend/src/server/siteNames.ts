// Turn the host names a phone looks up (DNS) into the site or app a person would recognise:
// "scontent-los2-1.xx.fbcdn.net" → "Facebook", "rr3---sn-x.googlevideo.com" → "YouTube".
// Anything not in the list is shown by its main domain ("news.bbc.co.uk" → "bbc.co.uk").

const KNOWN: [RegExp, string][] = [
  [/(^|\.)(googlevideo\.com|youtube\.com|ytimg\.com|youtu\.be|youtubei\.googleapis\.com|yt3\.ggpht\.com)$/, "YouTube"],
  [/(^|\.)(facebook\.com|fbcdn\.net|fb\.com|facebook\.net|fbsbx\.com|messenger\.com)$/, "Facebook"],
  [/(^|\.)(instagram\.com|cdninstagram\.com|igcdn\.com)$/, "Instagram"],
  [/(^|\.)(whatsapp\.com|whatsapp\.net|wa\.me)$/, "WhatsApp"],
  [/(^|\.)(tiktok\.com|tiktokv\.com|tiktokcdn\.com|tiktokcdn-us\.com|byteoversea\.com|ibytedtos\.com|ibyteimg\.com|muscdn\.com|bytefcdn-oversea\.com|byteglb\.com|byteintl\.com|byteintlapi\.com|bytedapm\.com|bytegecko\.com|bytetcdn\.com|pstatp\.com|ttwstatic\.com|ttlivecdn\.com|tiktokw\.us|tiktokv\.us|tiktokv\.eu|tiktokcdn-eu\.com)$/, "TikTok"],
  [/(^|\.)(snapchat\.com|sc-cdn\.net|snap-dev\.net|snapkit\.com)$/, "Snapchat"],
  [/(^|\.)(twitter\.com|x\.com|twimg\.com|t\.co)$/, "X (Twitter)"],
  [/(^|\.)(netflix\.com|nflxvideo\.net|nflximg\.net|nflxext\.com|nflxso\.net)$/, "Netflix"],
  [/(^|\.)(telegram\.org|t\.me|telegram\.me|cdn-telegram\.org)$/, "Telegram"],
  [/(^|\.)(spotify\.com|scdn\.co|spotifycdn\.com)$/, "Spotify"],
  [/(^|\.)(boomplay\.com|boomplaymusic\.com)$/, "Boomplay"],
  [/(^|\.)(audiomack\.com)$/, "Audiomack"],
  [/(^|\.)(apple\.com|icloud\.com|mzstatic\.com|apple-cloudkit\.com|aaplimg\.com|cdn-apple\.com|apple-dns\.net|icloud-content\.com|me\.com|itunes\.com)$/, "Apple / iCloud"],
  [/(^|\.)(play\.google\.com|android\.clients\.google\.com|gvt1\.com|gvt2\.com|play-fe\.googleapis\.com|play-lh\.googleusercontent\.com)$/, "Google Play / Android updates"],
  [/(^|\.)(gmail\.com|mail\.google\.com|inbox\.google\.com)$/, "Gmail"],
  // What phones and apps call by themselves: not a visit to Google.
  [/(^|\.)(googleapis\.com|gstatic\.com|googlesyndication\.com|googleadservices\.com|doubleclick\.net|google-analytics\.com|googletagmanager\.com|app-measurement\.com|crashlytics\.com|mtalk\.google\.com|clients\d*\.google\.com|connectivitycheck\.android\.com)$/, "Google services"],
  [/(^|\.)(appsflyer\.com|appsflyersdk\.com|adjust\.com|adjust\.world|branch\.io|sentry\.io|onesignal\.com|applovin\.com|applvn\.com|unityads\.unity3d\.com|vungle\.com)$/, "App ads and reports"],
  [/(^|\.)(google\.com|google\.com\.gh|googleusercontent\.com)$/, "Google"],
  [/(^|\.)(microsoft\.com|windowsupdate\.com|live\.com|office\.com|office365\.com|msftconnecttest\.com|msn\.com|bing\.com|outlook\.com|skype\.com|xboxlive\.com|azureedge\.net)$/, "Microsoft / Windows"],
  [/(^|\.)(zoom\.us|zoom\.com|zoomgov\.com)$/, "Zoom"],
  [/(^|\.)(amazon\.com|amazonvideo\.com|primevideo\.com|aiv-cdn\.net)$/, "Amazon / Prime Video"],
  [/(^|\.)(linkedin\.com|licdn\.com)$/, "LinkedIn"],
  [/(^|\.)(pinterest\.com|pinimg\.com)$/, "Pinterest"],
  [/(^|\.)(reddit\.com|redd\.it|redditmedia\.com|redditstatic\.com)$/, "Reddit"],
  [/(^|\.)(chatgpt\.com|openai\.com|oaistatic\.com|oaiusercontent\.com)$/, "ChatGPT"],
  [/(^|\.)(claude\.ai|anthropic\.com)$/, "Claude"],
  [/(^|\.)(wikipedia\.org|wikimedia\.org)$/, "Wikipedia"],
  [/(^|\.)(sportybet\.com)$/, "SportyBet"],
  [/(^|\.)(betway\.com|betway\.com\.gh)$/, "Betway"],
  [/(^|\.)(1xbet\.com)$/, "1xBet"],
  [/(^|\.)(mtn\.com|mtn\.com\.gh|momo\.mtn\.com)$/, "MTN"],
  [/(^|\.)(steampowered\.com|steamcontent\.com|steamstatic\.com)$/, "Steam"],
  [/(^|\.)(roblox\.com|rbxcdn\.com)$/, "Roblox"],
  [/(^|\.)(pubgmobile\.com|igamecj\.com|gcloudsdk\.com)$/, "PUBG Mobile"],
  [/(^|\.)(freefiremobile\.com|garena\.com|ff\.garena\.com)$/, "Free Fire"],
  [/(^|\.)(callofduty\.com|activision\.com)$/, "Call of Duty"],
];

// Second-level labels that are part of a country suffix (co.uk, com.gh, …).
const COUNTRY_SECOND = new Set(["co", "com", "org", "net", "gov", "edu", "ac", "or", "ne", "go", "mil"]);

/** The main domain of a host name: "a.b.example.com" → "example.com", "x.bbc.co.uk" → "bbc.co.uk". */
export function mainDomain(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const last = parts[parts.length - 1], second = parts[parts.length - 2];
  if (last.length === 2 && COUNTRY_SECOND.has(second)) return parts.slice(-3).join(".");
  return parts.slice(-2).join(".");
}

/** The site or app a host name belongs to. */
export function siteName(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, "");
  for (const [pattern, name] of KNOWN) if (pattern.test(h)) return name;
  return mainDomain(h) || h;
}

const GOOGLE = new Set(["Google", "YouTube", "Gmail", "Google services", "Google Play / Android updates"]);
/** One address can carry several sites. Their common name, when they are one company's; null when nobody can tell. */
export const sharedName = (sites: string[]): string | null => (sites.every((s) => GOOGLE.has(s)) ? "Google" : null);

/** Category for the colour/icon on the page. */
export function siteKind(site: string): "video" | "social" | "messaging" | "music" | "games" | "betting" | "updates" | "other" {
  if (["YouTube", "Netflix", "Amazon / Prime Video", "TikTok"].includes(site)) return "video";
  if (["Facebook", "Instagram", "Snapchat", "X (Twitter)", "LinkedIn", "Pinterest", "Reddit"].includes(site)) return "social";
  if (["WhatsApp", "Telegram", "Gmail", "Zoom"].includes(site)) return "messaging";
  if (["Spotify", "Boomplay", "Audiomack"].includes(site)) return "music";
  if (["Steam", "Roblox", "PUBG Mobile", "Free Fire", "Call of Duty"].includes(site)) return "games";
  if (["SportyBet", "Betway", "1xBet"].includes(site)) return "betting";
  if (["Apple / iCloud", "Google Play / Android updates", "Google services", "App ads and reports", "Microsoft / Windows"].includes(site)) return "updates";
  return "other";
}
