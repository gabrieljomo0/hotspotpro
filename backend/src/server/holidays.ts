// The built-in calendar of holidays and celebrations. On such a day a greeting shows by itself on the landing
// page, on the captive portals and in the business dashboards (announcements.ts asks here), and a business can
// wish its customers by SMS (greetings.ts). Which days count depends on the country: the business's own, or on
// the landing page the visitor's (from their time zone).
//
// Super admin → Greetings & notices: everything on or off, each day on or off, its words, sticker, date, and
// days of one's own. Islamic dates come from the calendar tables built into Node; the real day can
// differ by one where the moon is watched, so any date can be set by hand for a year.

import { platformSettings, setPlatformSettings } from "./store";
import { REGIONS } from "./region";

export type HolidayEffect = "snow" | "confetti" | "hearts";
export type HolidayWords = { title: string; message: string; /** The text to customers; {business} is the business's name. */ sms: string; sticker: string; /** "": nothing falls. */ effect?: HolidayEffect | "" };
type When =
  | { on: string } // MM-DD
  | { easter: number; orthodox?: boolean } // days from Easter Sunday
  | { month: number; weekday: number; nth: number } // 4th Thursday of November; nth -1 = the last one
  | { islamic: [month: number, day: number] }
  | { dates: Record<number, string> } // MM-DD, by year
  | { once: string }; // YYYY-MM-DD
type Holiday = HolidayWords & { id: string; name: string; when: When; /** How many days the greeting shows (1), and how many days before the day it starts (0). */ days?: number; early?: number; only?: string[]; except?: string[] };

export type OwnHoliday = HolidayWords & { id: string; name: string; /** MM-DD every year, or YYYY-MM-DD once. */ date: string; days: number; /** Empty: everywhere. */ countries: string[] };
export type HolidayEdit = Partial<HolidayWords> & { off?: boolean; /** The day set by hand, by year. */ dates?: Record<string, string> };
export type HolidaySettings = {
  /** The whole calendar off. Missing = on. */
  off?: boolean;
  /** Where the greetings show. Missing = shown. */
  hideSite?: boolean; hideDashboards?: boolean; hidePortals?: boolean;
  display?: "strip" | "popup" | "corner";
  /** Businesses may not text their customers from the Greetings page. */
  smsOff?: boolean;
  /** Businesses may include people who bought online and ticked "Send me offers" (their numbers stay hidden). Off until switched on. */
  smsOnline?: boolean;
  days?: Record<string, HolidayEdit>;
  own?: OwnHoliday[];
  updatedAt?: string;
};

const AFRICA = REGIONS.slice(0, REGIONS.findIndex((r) => r.country === "India")).map((r) => r.country);
const MUSLIM = ["Saudi Arabia", "Qatar", "United Arab Emirates", "Iraq", "Pakistan", "Turkey", "Somalia", "Algeria", "Morocco", "Tunisia", "Mauritania"];
const EID = [...MUSLIM, "Ghana", "Nigeria", "Kenya", "Uganda", "Tanzania", "Rwanda", "Burundi", "Ethiopia", "South Sudan", "Malawi", "Mozambique", "Cameroon", "Gabon", "Chad", "Central African Republic", "Côte d'Ivoire", "Senegal", "Mali", "Burkina Faso", "Niger", "Togo", "Benin", "Guinea", "Sierra Leone", "Liberia", "The Gambia", "Egypt", "Sudan", "Madagascar", "Mauritius", "India", "Bangladesh", "Nepal", "Sri Lanka", "Indonesia", "Philippines", "Malaysia", "Singapore", "Jordan", "Lebanon", "United Kingdom", "Fiji"];
const LUNAR = ["China", "Singapore", "Malaysia", "Vietnam", "South Korea", "Indonesia", "Philippines"];
const MOTHERS_MAY = ["Ghana", "Kenya", "Uganda", "Tanzania", "Zambia", "Zimbabwe", "South Africa", "Botswana", "Namibia", "United States", "Canada", "Jamaica", "India", "Pakistan", "Bangladesh", "Sri Lanka", "Philippines", "Malaysia", "Singapore", "Japan", "China", "Germany", "Italy", "Netherlands", "Belgium", "Ukraine", "Turkey", "Brazil", "Chile", "Colombia", "Peru", "Ecuador", "Venezuela", "Australia", "New Zealand"];
const FATHERS_JUNE = ["Ghana", "Nigeria", "Kenya", "Uganda", "Zambia", "Zimbabwe", "South Africa", "United States", "Canada", "Jamaica", "United Kingdom", "Ireland", "France", "Netherlands", "Ukraine", "Turkey", "India", "Pakistan", "Bangladesh", "Sri Lanka", "Philippines", "Malaysia", "Singapore", "Japan", "China", "Mexico", "Colombia", "Peru", "Ecuador", "Venezuela", "Chile", "Argentina"];

const mothersDay: HolidayWords = { title: "Happy Mother's Day!", message: "To every mother: thank you for all you do.", sms: "Happy Mother's Day! To every mother: thank you for all you do. From {business}", sticker: "💐", effect: "hearts" };
const easter: HolidayWords = { title: "Happy Easter!", message: "Wishing you peace and joy this Easter.", sms: "Happy Easter! Wishing you and your family peace and joy. From {business}", sticker: "🐣" };
const goodFriday: HolidayWords = { title: "A blessed Good Friday", message: "Wishing you a peaceful day.", sms: "Wishing you a blessed Good Friday. From {business}", sticker: "🕊️" };

const FEASTS: Holiday[] = [
  { id: "new-year", name: "New Year", when: { on: "01-01" }, days: 2, title: "Happy New Year!", message: "Thank you for being with us. We wish you a great year ahead.", sms: "Happy New Year! Thank you for being with us. We wish you a great year ahead. From {business}", sticker: "🎆", effect: "confetti" },
  { id: "orthodox-christmas", name: "Orthodox Christmas", when: { on: "01-07" }, only: ["Ethiopia", "Egypt"], title: "Merry Christmas!", message: "Wishing you and your family joy and peace.", sms: "Merry Christmas! Wishing you and your family joy and peace. From {business}", sticker: "🎄", effect: "snow" },
  { id: "lunar-new-year", name: "Lunar New Year", when: { dates: { 2027: "02-06", 2028: "01-26", 2029: "02-13", 2030: "02-03", 2031: "01-23", 2032: "02-11", 2033: "01-31", 2034: "02-19", 2035: "02-08" } }, days: 3, only: LUNAR, title: "Happy Lunar New Year!", message: "Wishing you health, luck and success.", sms: "Happy Lunar New Year! Wishing you health, luck and success. From {business}", sticker: "🧧", effect: "confetti" },
  { id: "valentine", name: "Valentine's Day", when: { on: "02-14" }, except: ["Saudi Arabia", "Pakistan", "Somalia", "Indonesia", "Malaysia"], title: "Happy Valentine's Day!", message: "Share the love today.", sms: "Happy Valentine's Day! Share the love today. From {business}", sticker: "❤️", effect: "hearts" },
  { id: "womens-day", name: "International Women's Day", when: { on: "03-08" }, title: "Happy Women's Day!", message: "Today we celebrate every woman.", sms: "Happy Women's Day! Today we celebrate you. From {business}", sticker: "🌷" },
  { id: "ramadan", name: "Start of Ramadan", when: { islamic: [9, 1] }, only: EID, title: "Ramadan Mubarak!", message: "Wishing you a peaceful and blessed month.", sms: "Ramadan Mubarak! Wishing you a peaceful and blessed month. From {business}", sticker: "🌙" },
  { id: "eid-fitr", name: "Eid al-Fitr", when: { islamic: [10, 1] }, days: 2, only: EID, title: "Eid Mubarak!", message: "Wishing you and your family a blessed Eid.", sms: "Eid Mubarak! Wishing you and your family a blessed Eid. From {business}", sticker: "🌙" },
  { id: "eid-adha", name: "Eid al-Adha", when: { islamic: [12, 10] }, days: 2, only: EID, title: "Eid Mubarak!", message: "Wishing you and your family a blessed Eid al-Adha.", sms: "Eid Mubarak! Wishing you and your family a blessed Eid al-Adha. From {business}", sticker: "🐑" },
  { id: "mothering-sunday", name: "Mother's Day", when: { easter: -21 }, only: ["United Kingdom", "Ireland", "Nigeria"], ...mothersDay },
  { id: "good-friday", name: "Good Friday", when: { easter: -2 }, except: [...MUSLIM, "Ethiopia", "Romania", "Ukraine", "Egypt"], ...goodFriday },
  { id: "easter", name: "Easter", when: { easter: 0 }, days: 2, except: [...MUSLIM, "Ethiopia", "Romania", "Ukraine", "Egypt"], ...easter },
  { id: "orthodox-good-friday", name: "Orthodox Good Friday", when: { easter: -2, orthodox: true }, only: ["Ethiopia", "Romania", "Ukraine"], ...goodFriday },
  { id: "orthodox-easter", name: "Orthodox Easter", when: { easter: 0, orthodox: true }, days: 2, only: ["Ethiopia", "Romania", "Ukraine", "Egypt"], ...easter },
  { id: "workers-day", name: "Workers' Day", when: { on: "05-01" }, except: ["United States", "Canada", "Australia", "New Zealand", "Japan", "Netherlands", "Saudi Arabia", "Qatar", "United Arab Emirates"], title: "Happy Workers' Day!", message: "Thank you to everyone who works hard every day.", sms: "Happy Workers' Day! Thank you for all your hard work. From {business}", sticker: "👷" },
  { id: "mothers-day", name: "Mother's Day", when: { month: 5, weekday: 0, nth: 2 }, only: MOTHERS_MAY, ...mothersDay },
  { id: "africa-day", name: "Africa Day", when: { on: "05-25" }, only: AFRICA, title: "Happy Africa Day!", message: "One continent, one people.", sms: "Happy Africa Day! From {business}", sticker: "🌍" },
  { id: "fathers-day", name: "Father's Day", when: { month: 6, weekday: 0, nth: 3 }, only: FATHERS_JUNE, title: "Happy Father's Day!", message: "To every father: thank you for all you do.", sms: "Happy Father's Day! To every father: thank you for all you do. From {business}", sticker: "👔" },
  // Worked out by astronomers years ahead; add more years here, or set the day on the super admin page.
  { id: "diwali", name: "Diwali", when: { dates: { 2026: "11-08", 2027: "10-29", 2028: "10-17", 2029: "11-05", 2030: "10-26" } }, only: ["India", "Nepal", "Mauritius"], title: "Happy Diwali!", message: "Wishing you light, joy and success.", sms: "Happy Diwali! Wishing you light, joy and success. From {business}", sticker: "🪔", effect: "confetti" },
  { id: "thanksgiving-us", name: "Thanksgiving", when: { month: 11, weekday: 4, nth: 4 }, only: ["United States"], title: "Happy Thanksgiving!", message: "We are thankful for you.", sms: "Happy Thanksgiving! We are thankful for you. From {business}", sticker: "🦃" },
  { id: "thanksgiving-ca", name: "Thanksgiving", when: { month: 10, weekday: 1, nth: 2 }, only: ["Canada"], title: "Happy Thanksgiving!", message: "We are thankful for you.", sms: "Happy Thanksgiving! We are thankful for you. From {business}", sticker: "🍁" },
  { id: "farmers-day", name: "Farmers' Day", when: { month: 12, weekday: 5, nth: 1 }, only: ["Ghana"], title: "Happy Farmers' Day!", message: "Thank you to everyone who feeds the nation.", sms: "Happy Farmers' Day! Thank you to everyone who feeds the nation. From {business}", sticker: "🌾" },
  { id: "christmas", name: "Christmas", when: { on: "12-25" }, early: 1, days: 3, except: ["Saudi Arabia", "Somalia", "Algeria", "Morocco", "Tunisia", "Mauritania", "Ethiopia"], title: "Merry Christmas!", message: "Wishing you and your family joy and peace.", sms: "Merry Christmas! Wishing you and your family joy and peace. From {business}", sticker: "🎄", effect: "snow" },
];

/** National days: the country, the day, and what it is called. */
const NATIONAL: [string, string, string][] = [
  ["Ghana", "03-06", "Independence Day"], ["Ghana", "07-01", "Republic Day"], ["Ghana", "09-21", "Founders' Day"],
  ["Nigeria", "10-01", "Independence Day"], ["Nigeria", "06-12", "Democracy Day"],
  ["Kenya", "12-12", "Jamhuri Day"], ["Kenya", "06-01", "Madaraka Day"], ["Kenya", "10-20", "Mashujaa Day"],
  ["Uganda", "10-09", "Independence Day"], ["Tanzania", "12-09", "Independence Day"], ["Rwanda", "07-04", "Liberation Day"], ["Burundi", "07-01", "Independence Day"],
  ["Ethiopia", "09-11", "New Year (Enkutatash)"], ["South Sudan", "07-09", "Independence Day"], ["Somalia", "07-01", "Independence Day"],
  ["Zambia", "10-24", "Independence Day"], ["Malawi", "07-06", "Independence Day"], ["Mozambique", "06-25", "Independence Day"], ["Zimbabwe", "04-18", "Independence Day"],
  ["Botswana", "09-30", "Botswana Day"], ["Namibia", "03-21", "Independence Day"], ["South Africa", "04-27", "Freedom Day"], ["South Africa", "09-24", "Heritage Day"],
  ["Lesotho", "10-04", "Independence Day"], ["Eswatini", "09-06", "Independence Day"], ["Angola", "11-11", "Independence Day"], ["DR Congo", "06-30", "Independence Day"],
  ["Congo", "08-15", "Independence Day"], ["Cameroon", "05-20", "National Day"], ["Gabon", "08-17", "Independence Day"], ["Chad", "08-11", "Independence Day"],
  ["Central African Republic", "08-13", "Independence Day"], ["Côte d'Ivoire", "08-07", "Independence Day"], ["Senegal", "04-04", "Independence Day"], ["Mali", "09-22", "Independence Day"],
  ["Burkina Faso", "08-05", "Independence Day"], ["Niger", "08-03", "Independence Day"], ["Togo", "04-27", "Independence Day"], ["Benin", "08-01", "Independence Day"],
  ["Guinea", "10-02", "Independence Day"], ["Sierra Leone", "04-27", "Independence Day"], ["Liberia", "07-26", "Independence Day"], ["The Gambia", "02-18", "Independence Day"],
  ["Mauritania", "11-28", "Independence Day"], ["Morocco", "11-18", "Independence Day"], ["Algeria", "07-05", "Independence Day"], ["Tunisia", "03-20", "Independence Day"],
  ["Egypt", "07-23", "National Day"], ["Madagascar", "06-26", "Independence Day"], ["Mauritius", "03-12", "National Day"],
  ["India", "08-15", "Independence Day"], ["India", "01-26", "Republic Day"], ["Pakistan", "08-14", "Independence Day"], ["Bangladesh", "03-26", "Independence Day"], ["Bangladesh", "12-16", "Victory Day"],
  ["Sri Lanka", "02-04", "Independence Day"], ["Indonesia", "08-17", "Independence Day"], ["Philippines", "06-12", "Independence Day"], ["Malaysia", "08-31", "Merdeka Day"],
  ["Thailand", "04-13", "Songkran"], ["Vietnam", "09-02", "National Day"], ["Myanmar", "01-04", "Independence Day"], ["Cambodia", "11-09", "Independence Day"], ["Singapore", "08-09", "National Day"],
  ["China", "10-01", "National Day"], ["Japan", "02-11", "National Foundation Day"], ["South Korea", "08-15", "Liberation Day"],
  ["United Arab Emirates", "12-02", "National Day"], ["Saudi Arabia", "09-23", "National Day"], ["Qatar", "12-18", "National Day"], ["Jordan", "05-25", "Independence Day"], ["Lebanon", "11-22", "Independence Day"], ["Iraq", "10-03", "National Day"],
  ["Turkey", "10-29", "Republic Day"], ["Ireland", "03-17", "St Patrick's Day"], ["France", "07-14", "National Day"], ["Germany", "10-03", "Unity Day"], ["Spain", "10-12", "National Day"], ["Portugal", "06-10", "Portugal Day"],
  ["Italy", "06-02", "Republic Day"], ["Netherlands", "04-27", "King's Day"], ["Belgium", "07-21", "National Day"], ["Poland", "11-11", "Independence Day"], ["Romania", "12-01", "National Day"], ["Ukraine", "08-24", "Independence Day"],
  ["United States", "07-04", "Independence Day"], ["Canada", "07-01", "Canada Day"], ["Mexico", "09-16", "Independence Day"], ["Guatemala", "09-15", "Independence Day"], ["Jamaica", "08-06", "Independence Day"], ["Haiti", "05-18", "Flag Day"],
  ["Dominican Republic", "02-27", "Independence Day"], ["Colombia", "07-20", "Independence Day"], ["Venezuela", "07-05", "Independence Day"], ["Peru", "07-28", "Independence Day"], ["Ecuador", "08-10", "Independence Day"], ["Bolivia", "08-06", "Independence Day"],
  ["Brazil", "09-07", "Independence Day"], ["Argentina", "07-09", "Independence Day"], ["Chile", "09-18", "Independence Day"], ["New Zealand", "02-06", "Waitangi Day"], ["Papua New Guinea", "09-16", "Independence Day"], ["Fiji", "10-10", "Fiji Day"],
];
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const nationalDays: Holiday[] = NATIONAL.map(([country, on, name]) => ({
  id: slug(`${country} ${name}`), name, when: { on }, only: [country],
  title: `Happy ${name}, ${country}!`, message: "We celebrate this day with you.", sms: `Happy ${name}, ${country}! We celebrate this day with you. From {business}`, sticker: "🎉", effect: "confetti" as const,
}));

const BUILT_IN: Holiday[] = [...FEASTS, ...nationalDays];

// ---------- the settings ----------

export const holidaySettings = (): HolidaySettings => platformSettings().holidays ?? {};

const isDay = (v: unknown, pattern: RegExp): v is string => typeof v === "string" && pattern.test(v) && (() => {
  const full = v.length === 5 ? `2028-${v}` : v; // 2028 has a 29 February
  const d = new Date(`${full}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === full;
})();
const YEARLY = /^\d\d-\d\d$/;
const ONCE = /^20\d\d-\d\d-\d\d$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EFFECTS = ["snow", "confetti", "hearts"];

/** The words the form sent. No effect is kept as an empty one, so it also replaces a built-in effect. */
function cleanWords(b: Record<string, unknown>): HolidayWords | { error: string } {
  const title = text(b.title, 120);
  if (!title) return { error: "Write the greeting." };
  const sms = text(b.sms, 480);
  if (!sms) return { error: "Write the SMS." };
  const sticker = text(b.sticker, 16);
  return { title, message: text(b.message, 600), sms, sticker: /^\p{Extended_Pictographic}/u.test(sticker) ? sticker : "", effect: EFFECTS.includes(String(b.effect)) ? (b.effect as HolidayEffect) : "" };
}

const save = (next: HolidaySettings) => setPlatformSettings({ holidays: { ...next, updatedAt: new Date().toISOString() } });

/** One change from the super admin page. Returns what was wrong, or null. */
export function changeHolidays(b: Record<string, unknown>): string | null {
  const s = holidaySettings();
  const id = text(b.id, 80);
  const known = BUILT_IN.some((h) => h.id === id);
  const own = s.own ?? [];
  if (b.action === "settings") {
    const next = { ...s };
    for (const k of ["off", "hideSite", "hideDashboards", "hidePortals", "smsOff", "smsOnline"] as const) if (typeof b[k] === "boolean") next[k] = b[k] as boolean;
    if (b.display === "strip" || b.display === "popup" || b.display === "corner") next.display = b.display;
    save(next);
    return null;
  }
  if (b.action === "toggle") {
    if (!known && !own.some((h) => h.id === id)) return "That day is not in the calendar.";
    save({ ...s, days: { ...s.days, [id]: { ...s.days?.[id], off: b.on !== true } } });
    return null;
  }
  if (b.action === "edit" && known) {
    const words = cleanWords(b);
    if ("error" in words) return words.error;
    const dates = { ...s.days?.[id]?.dates };
    // The day in one year, set by hand; empty = as worked out.
    const year = String(b.year ?? "");
    if (/^20\d\d$/.test(year)) {
      if (b.date === "" || b.date === undefined) delete dates[year];
      else if (!isDay(b.date, ONCE) || !b.date.startsWith(year)) return `Choose a day in ${year}.`;
      else dates[year] = b.date;
    }
    save({ ...s, days: { ...s.days, [id]: { off: s.days?.[id]?.off, ...words, ...(Object.keys(dates).length ? { dates } : {}) } } });
    return null;
  }
  if (b.action === "reset" && known) {
    const days = { ...s.days };
    if (days[id]?.off) days[id] = { off: true };
    else delete days[id];
    save({ ...s, days });
    return null;
  }
  if (b.action === "add" || b.action === "edit") {
    const words = cleanWords(b);
    if ("error" in words) return words.error;
    const name = text(b.name, 60);
    if (!name) return "Give the day a name.";
    if (!isDay(b.date, YEARLY) && !isDay(b.date, ONCE)) return "Choose the day.";
    const days = Math.min(14, Math.max(1, Math.round(Number(b.days)) || 1));
    const countries = (Array.isArray(b.countries) ? b.countries : []).filter((c): c is string => REGIONS.some((r) => r.country === c));
    const row: OwnHoliday = { id: b.action === "edit" ? id : `own-${Date.now().toString(36)}`, name, date: b.date as string, days, countries, ...words };
    if (b.action === "edit" && !own.some((h) => h.id === id)) return "That day is not in the calendar.";
    if (b.action === "add" && own.length >= 100) return "There are 100 days of your own already. Delete one first.";
    save({ ...s, own: b.action === "edit" ? own.map((h) => (h.id === id ? row : h)) : [...own, row] });
    return null;
  }
  if (b.action === "delete") {
    if (!own.some((h) => h.id === id)) return "Only days you added can be deleted. Switch the others off.";
    const days = { ...s.days };
    delete days[id];
    save({ ...s, days, own: own.filter((h) => h.id !== id) });
    return null;
  }
  return "Unknown action.";
}

// ---------- which day it is ----------

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => iso(at(day) + n * DAY);

/** Easter Sunday (Meeus). The Orthodox one follows the Julian calendar, 13 days behind until 2099. */
function easterSunday(y: number, orthodox = false): string {
  if (orthodox) {
    const d = (19 * (y % 19) + 15) % 30;
    const e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7;
    const month = Math.floor((d + e + 114) / 31);
    return iso(Date.UTC(y, month - 1, ((d + e + 114) % 31) + 1) + 13 * DAY);
  }
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return iso(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
}

const lunarDays = new Map<string, string[]>();
/** The days of year `y` that are this Islamic month and day (that year is shorter: it can be two). */
function islamicDays(y: number, month: number, day: number): string[] {
  const key = `${y}|${month}|${day}`;
  const known = lunarDays.get(key);
  if (known) return known;
  const f = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { timeZone: "UTC", month: "numeric", day: "numeric" });
  const found: string[] = [];
  for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += DAY) {
    const parts = f.formatToParts(t);
    if (parts.find((p) => p.type === "month")?.value === String(month) && parts.find((p) => p.type === "day")?.value === String(day)) found.push(iso(t));
  }
  lunarDays.set(key, found);
  return found;
}

function daysIn(when: When, y: number): string[] {
  if ("on" in when) return [`${y}-${when.on}`].filter((d) => iso(at(d)) === d);
  if ("easter" in when) return [addDays(easterSunday(y, when.orthodox), when.easter)];
  if ("islamic" in when) return islamicDays(y, ...when.islamic);
  if ("dates" in when) return when.dates[y] ? [`${y}-${when.dates[y]}`] : [];
  if ("once" in when) return when.once.startsWith(`${y}-`) ? [when.once] : [];
  const first = new Date(Date.UTC(y, when.month - 1, 1)).getUTCDay();
  return [iso(Date.UTC(y, when.month - 1, 1 + ((when.weekday - first + 7) % 7) + 7 * (when.nth - 1)))];
}

export type HolidayOn = HolidayWords & {
  id: string; name: string; /** The day itself, and the first and last day the greeting shows. */ date: string; from: string; until: string;
  /** Empty: everywhere (but not in `except`). */ countries: string[]; except: string[]; own: boolean; off: boolean; edited: boolean; dateSet: boolean; /** Follows the moon: the day can shift by one. */ moon: boolean;
};

/** Every day in the calendar in one year, also the ones switched off, in order. */
export function holidaysIn(y: number, s = holidaySettings()): HolidayOn[] {
  const mine: Holiday[] = (s.own ?? []).map((h) => ({ ...h, when: YEARLY.test(h.date) ? { on: h.date } : { once: h.date }, only: h.countries.length ? h.countries : undefined }));
  return [...BUILT_IN, ...mine].flatMap((h) => {
    const edit = s.days?.[h.id];
    const { off, dates, ...words } = edit ?? {};
    const own = !BUILT_IN.includes(h);
    const set = dates?.[String(y)];
    return (set ? [set] : daysIn(h.when, y)).map((date) => {
      const from = addDays(date, -(h.early ?? 0));
      return {
        id: h.id, name: h.name, title: h.title, message: h.message, sms: h.sms, sticker: h.sticker, ...words, effect: (words.effect ?? h.effect) || undefined,
        date, from, until: addDays(from, (h.days ?? 1) - 1), countries: h.only ?? [], except: h.except ?? [],
        own, off: off === true, edited: !own && Object.keys(words).length > 0, dateSet: !!set, moon: "islamic" in h.when,
      };
    });
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** Today's date where this time zone is. */
export function localDay(now: number, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return iso(now);
  }
}

/** Is it kept there? No country known: only what is kept (nearly) everywhere. */
const keptIn = (h: HolidayOn, country?: string) => (h.countries.length ? !!country && h.countries.includes(country) : !country || !h.except.includes(country));

/** The days switched on in this country from `day` on, for `length` days, in order. */
export function comingHolidays(country: string | undefined, day: string, length: number, s = holidaySettings()): HolidayOn[] {
  if (s.off) return [];
  const last = addDays(day, length);
  // One that began in December can still be showing in January.
  const years = [...new Set([Number(addDays(day, -14).slice(0, 4)), Number(day.slice(0, 4)), Number(last.slice(0, 4))])];
  return years.flatMap((y) => holidaysIn(y, s))
    .filter((h) => !h.off && keptIn(h, country) && h.until >= day && h.from <= last);
}

let cache: { key: string; list: HolidayOn[] } | null = null;
/** The greetings showing now, the country's own days first. At most two at once. */
export function holidaysNow(where: { country?: string; timezone?: string }, now = Date.now()): HolidayOn[] {
  const s = holidaySettings();
  if (s.off) return [];
  const day = localDay(now, where.timezone ?? "UTC");
  // Asked on every page load: worked out once for a country, a day and the settings.
  const key = `${where.country ?? ""}|${day}|${s.updatedAt ?? ""}`;
  if (cache?.key !== key) {
    const list = comingHolidays(where.country, day, 0, s).filter((h) => h.from <= day);
    cache = { key, list: [...list.filter((h) => h.countries.length), ...list.filter((h) => !h.countries.length)].slice(0, 2) };
  }
  return cache.list;
}

/** The country a visitor's time zone belongs to, for the landing page. */
export function countryOfZone(zone: string | null | undefined): { country?: string; timezone?: string } {
  if (!zone || zone.length > 60 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(zone)) return {};
  const more: Record<string, string> = { "America/Chicago": "United States", "America/Denver": "United States", "America/Los_Angeles": "United States", "America/Phoenix": "United States", "America/Vancouver": "Canada", "America/Edmonton": "Canada", "America/Winnipeg": "Canada", "America/Halifax": "Canada", "Asia/Calcutta": "India", "Asia/Katmandu": "Nepal", "Asia/Saigon": "Vietnam", "Asia/Rangoon": "Myanmar", "Europe/Kyiv": "Ukraine", "Africa/Lubumbashi": "DR Congo", "Africa/Asmera": "", "America/Buenos_Aires": "Argentina", "Australia/Melbourne": "Australia", "Australia/Brisbane": "Australia", "Australia/Perth": "Australia" };
  return { country: REGIONS.find((r) => r.timezone === zone)?.country ?? (more[zone] || undefined), timezone: zone };
}
