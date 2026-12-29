// The same rule as backend/src/server/loginName.ts: a login name that could be somebody's website gets ".wifi" instead.

/** Browsers only open these over https, whatever the name in front. */
const HTTPS_ONLY = new Set(["dev", "app", "page", "new", "day", "foo", "zip", "mov", "google", "gle", "bank", "insurance", "how", "soy", "ing", "meme", "phd", "prof", "dad", "rsvp", "boo", "channel", "nexus", "esq", "chrome", "android"]);
const WEBSITES = new Set(["com", "net", "org", "info", "biz", "pro", "name", "mobi", "online", "site", "store", "xyz", "tech", "cloud", "africa"]);
const SECOND = new Set(["com", "co", "org", "net", "biz", "edu", "gov", "ac", "or", "ne"]);

export const cleanLoginName = (value: string) => value.toLowerCase().replace(/[^a-z0-9.-]/g, "").replace(/^\.+|\.+$/g, "").replace(/\.{2,}/g, ".").slice(0, 48);

/** Could this name be somebody's website? */
export function isPublicSite(name: string): boolean {
  const parts = cleanLoginName(name).split(".");
  const last = parts[parts.length - 1];
  if (parts.length < 2) return false;
  if (HTTPS_ONLY.has(last)) return true;
  if (parts.length === 2) return WEBSITES.has(last) || last.length === 2;
  return parts.length === 3 && last.length === 2 && SECOND.has(parts[1]);
}

/** The name the router uses for one that was typed. */
export function safeLoginName(typed: string): string {
  const name = cleanLoginName(typed);
  return isPublicSite(name) ? `${name.split(".")[0].slice(0, 43)}.wifi` : name;
}
