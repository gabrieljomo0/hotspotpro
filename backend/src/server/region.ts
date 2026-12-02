// The business's country: its time zone (router clocks, open-port schedules), phone dialling code (SMS)
// and currency (prices on the customer portal). Set once in Settings → Country & region. Missing = Ghana.

import { getState } from "./store";

export type Region = { country: string; timezone: string; dialCode: string; currency: string; symbol: string };

/** Countries with an active hotspot (WiFi voucher) market, mostly in Africa. */
export const REGIONS: Region[] = [
  { country: "Ghana", timezone: "Africa/Accra", dialCode: "233", currency: "GHS", symbol: "GH₵" },
  { country: "Nigeria", timezone: "Africa/Lagos", dialCode: "234", currency: "NGN", symbol: "₦" },
  { country: "Kenya", timezone: "Africa/Nairobi", dialCode: "254", currency: "KES", symbol: "KSh" },
  { country: "Uganda", timezone: "Africa/Kampala", dialCode: "256", currency: "UGX", symbol: "USh" },
  { country: "Tanzania", timezone: "Africa/Dar_es_Salaam", dialCode: "255", currency: "TZS", symbol: "TSh" },
  { country: "Rwanda", timezone: "Africa/Kigali", dialCode: "250", currency: "RWF", symbol: "FRw" },
  { country: "Burundi", timezone: "Africa/Bujumbura", dialCode: "257", currency: "BIF", symbol: "FBu" },
  { country: "Ethiopia", timezone: "Africa/Addis_Ababa", dialCode: "251", currency: "ETB", symbol: "Br" },
  { country: "South Sudan", timezone: "Africa/Juba", dialCode: "211", currency: "SSP", symbol: "SSP" },
  { country: "Somalia", timezone: "Africa/Mogadishu", dialCode: "252", currency: "USD", symbol: "US$" },
  { country: "Zambia", timezone: "Africa/Lusaka", dialCode: "260", currency: "ZMW", symbol: "K" },
  { country: "Malawi", timezone: "Africa/Blantyre", dialCode: "265", currency: "MWK", symbol: "MK" },
  { country: "Mozambique", timezone: "Africa/Maputo", dialCode: "258", currency: "MZN", symbol: "MT" },
  { country: "Zimbabwe", timezone: "Africa/Harare", dialCode: "263", currency: "USD", symbol: "US$" },
  { country: "Botswana", timezone: "Africa/Gaborone", dialCode: "267", currency: "BWP", symbol: "P" },
  { country: "Namibia", timezone: "Africa/Windhoek", dialCode: "264", currency: "NAD", symbol: "N$" },
  { country: "South Africa", timezone: "Africa/Johannesburg", dialCode: "27", currency: "ZAR", symbol: "R" },
  { country: "Lesotho", timezone: "Africa/Maseru", dialCode: "266", currency: "LSL", symbol: "L" },
  { country: "Eswatini", timezone: "Africa/Mbabane", dialCode: "268", currency: "SZL", symbol: "E" },
  { country: "Angola", timezone: "Africa/Luanda", dialCode: "244", currency: "AOA", symbol: "Kz" },
  { country: "DR Congo", timezone: "Africa/Kinshasa", dialCode: "243", currency: "CDF", symbol: "FC" },
  { country: "Congo", timezone: "Africa/Brazzaville", dialCode: "242", currency: "XAF", symbol: "FCFA" },
  { country: "Cameroon", timezone: "Africa/Douala", dialCode: "237", currency: "XAF", symbol: "FCFA" },
  { country: "Gabon", timezone: "Africa/Libreville", dialCode: "241", currency: "XAF", symbol: "FCFA" },
  { country: "Chad", timezone: "Africa/Ndjamena", dialCode: "235", currency: "XAF", symbol: "FCFA" },
  { country: "Central African Republic", timezone: "Africa/Bangui", dialCode: "236", currency: "XAF", symbol: "FCFA" },
  { country: "Côte d'Ivoire", timezone: "Africa/Abidjan", dialCode: "225", currency: "XOF", symbol: "CFA" },
  { country: "Senegal", timezone: "Africa/Dakar", dialCode: "221", currency: "XOF", symbol: "CFA" },
  { country: "Mali", timezone: "Africa/Bamako", dialCode: "223", currency: "XOF", symbol: "CFA" },
  { country: "Burkina Faso", timezone: "Africa/Ouagadougou", dialCode: "226", currency: "XOF", symbol: "CFA" },
  { country: "Niger", timezone: "Africa/Niamey", dialCode: "227", currency: "XOF", symbol: "CFA" },
  { country: "Togo", timezone: "Africa/Lome", dialCode: "228", currency: "XOF", symbol: "CFA" },
  { country: "Benin", timezone: "Africa/Porto-Novo", dialCode: "229", currency: "XOF", symbol: "CFA" },
  { country: "Guinea", timezone: "Africa/Conakry", dialCode: "224", currency: "GNF", symbol: "FG" },
  { country: "Sierra Leone", timezone: "Africa/Freetown", dialCode: "232", currency: "SLE", symbol: "Le" },
  { country: "Liberia", timezone: "Africa/Monrovia", dialCode: "231", currency: "LRD", symbol: "L$" },
  { country: "The Gambia", timezone: "Africa/Banjul", dialCode: "220", currency: "GMD", symbol: "D" },
  { country: "Mauritania", timezone: "Africa/Nouakchott", dialCode: "222", currency: "MRU", symbol: "UM" },
  { country: "Morocco", timezone: "Africa/Casablanca", dialCode: "212", currency: "MAD", symbol: "DH" },
  { country: "Algeria", timezone: "Africa/Algiers", dialCode: "213", currency: "DZD", symbol: "DA" },
  { country: "Tunisia", timezone: "Africa/Tunis", dialCode: "216", currency: "TND", symbol: "DT" },
  { country: "Egypt", timezone: "Africa/Cairo", dialCode: "20", currency: "EGP", symbol: "E£" },
  { country: "Sudan", timezone: "Africa/Khartoum", dialCode: "249", currency: "SDG", symbol: "SDG" },
  { country: "Madagascar", timezone: "Indian/Antananarivo", dialCode: "261", currency: "MGA", symbol: "Ar" },
  { country: "Mauritius", timezone: "Indian/Mauritius", dialCode: "230", currency: "MUR", symbol: "Rs" },
];

export const DEFAULT_REGION = REGIONS[0];

/** The current business's region (inside a request or a per-business timer). */
export function region(): Region {
  const saved = getState("region")?.value as { country?: string } | undefined;
  return REGIONS.find((r) => r.country === saved?.country) ?? DEFAULT_REGION;
}

/** Minutes since local midnight in a time zone (falls back to UTC if the zone is unknown). */
export function localMinutes(now: number, timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    const m = Number(parts.find((p) => p.type === "minute")?.value);
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  } catch {
    /* unknown zone */
  }
  const d = new Date(now);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
