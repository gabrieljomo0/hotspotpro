// The business's country: its time zone (router clocks, open-port schedules), phone dialling code (SMS)
// and currency (prices on the customer portal). Set once in Settings → Country & region. Missing = Ghana.

import { getState } from "./store";

export type Region = { country: string; timezone: string; dialCode: string; currency: string; symbol: string };

/** Countries a hotspot business can choose (Africa first, then the rest of the world). */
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
  // Beyond Africa: anyone running a hotspot business.
  { country: "India", timezone: "Asia/Kolkata", dialCode: "91", currency: "INR", symbol: "₹" },
  { country: "Pakistan", timezone: "Asia/Karachi", dialCode: "92", currency: "PKR", symbol: "Rs" },
  { country: "Bangladesh", timezone: "Asia/Dhaka", dialCode: "880", currency: "BDT", symbol: "৳" },
  { country: "Nepal", timezone: "Asia/Kathmandu", dialCode: "977", currency: "NPR", symbol: "Rs" },
  { country: "Sri Lanka", timezone: "Asia/Colombo", dialCode: "94", currency: "LKR", symbol: "Rs" },
  { country: "Indonesia", timezone: "Asia/Jakarta", dialCode: "62", currency: "IDR", symbol: "Rp" },
  { country: "Philippines", timezone: "Asia/Manila", dialCode: "63", currency: "PHP", symbol: "₱" },
  { country: "Malaysia", timezone: "Asia/Kuala_Lumpur", dialCode: "60", currency: "MYR", symbol: "RM" },
  { country: "Thailand", timezone: "Asia/Bangkok", dialCode: "66", currency: "THB", symbol: "฿" },
  { country: "Vietnam", timezone: "Asia/Ho_Chi_Minh", dialCode: "84", currency: "VND", symbol: "₫" },
  { country: "Myanmar", timezone: "Asia/Yangon", dialCode: "95", currency: "MMK", symbol: "K" },
  { country: "Cambodia", timezone: "Asia/Phnom_Penh", dialCode: "855", currency: "KHR", symbol: "៛" },
  { country: "Singapore", timezone: "Asia/Singapore", dialCode: "65", currency: "SGD", symbol: "S$" },
  { country: "China", timezone: "Asia/Shanghai", dialCode: "86", currency: "CNY", symbol: "¥" },
  { country: "Japan", timezone: "Asia/Tokyo", dialCode: "81", currency: "JPY", symbol: "¥" },
  { country: "South Korea", timezone: "Asia/Seoul", dialCode: "82", currency: "KRW", symbol: "₩" },
  { country: "United Arab Emirates", timezone: "Asia/Dubai", dialCode: "971", currency: "AED", symbol: "AED" },
  { country: "Saudi Arabia", timezone: "Asia/Riyadh", dialCode: "966", currency: "SAR", symbol: "SR" },
  { country: "Qatar", timezone: "Asia/Qatar", dialCode: "974", currency: "QAR", symbol: "QR" },
  { country: "Jordan", timezone: "Asia/Amman", dialCode: "962", currency: "JOD", symbol: "JD" },
  { country: "Lebanon", timezone: "Asia/Beirut", dialCode: "961", currency: "LBP", symbol: "LL" },
  { country: "Iraq", timezone: "Asia/Baghdad", dialCode: "964", currency: "IQD", symbol: "IQD" },
  { country: "Turkey", timezone: "Europe/Istanbul", dialCode: "90", currency: "TRY", symbol: "₺" },
  { country: "United Kingdom", timezone: "Europe/London", dialCode: "44", currency: "GBP", symbol: "£" },
  { country: "Ireland", timezone: "Europe/Dublin", dialCode: "353", currency: "EUR", symbol: "€" },
  { country: "France", timezone: "Europe/Paris", dialCode: "33", currency: "EUR", symbol: "€" },
  { country: "Germany", timezone: "Europe/Berlin", dialCode: "49", currency: "EUR", symbol: "€" },
  { country: "Spain", timezone: "Europe/Madrid", dialCode: "34", currency: "EUR", symbol: "€" },
  { country: "Portugal", timezone: "Europe/Lisbon", dialCode: "351", currency: "EUR", symbol: "€" },
  { country: "Italy", timezone: "Europe/Rome", dialCode: "39", currency: "EUR", symbol: "€" },
  { country: "Netherlands", timezone: "Europe/Amsterdam", dialCode: "31", currency: "EUR", symbol: "€" },
  { country: "Belgium", timezone: "Europe/Brussels", dialCode: "32", currency: "EUR", symbol: "€" },
  { country: "Poland", timezone: "Europe/Warsaw", dialCode: "48", currency: "PLN", symbol: "zł" },
  { country: "Romania", timezone: "Europe/Bucharest", dialCode: "40", currency: "RON", symbol: "lei" },
  { country: "Ukraine", timezone: "Europe/Kiev", dialCode: "380", currency: "UAH", symbol: "₴" },
  { country: "United States", timezone: "America/New_York", dialCode: "1", currency: "USD", symbol: "$" },
  { country: "Canada", timezone: "America/Toronto", dialCode: "1", currency: "CAD", symbol: "CA$" },
  { country: "Mexico", timezone: "America/Mexico_City", dialCode: "52", currency: "MXN", symbol: "MX$" },
  { country: "Guatemala", timezone: "America/Guatemala", dialCode: "502", currency: "GTQ", symbol: "Q" },
  { country: "Jamaica", timezone: "America/Jamaica", dialCode: "1876", currency: "JMD", symbol: "J$" },
  { country: "Haiti", timezone: "America/Port-au-Prince", dialCode: "509", currency: "HTG", symbol: "G" },
  { country: "Dominican Republic", timezone: "America/Santo_Domingo", dialCode: "1809", currency: "DOP", symbol: "RD$" },
  { country: "Colombia", timezone: "America/Bogota", dialCode: "57", currency: "COP", symbol: "COL$" },
  { country: "Venezuela", timezone: "America/Caracas", dialCode: "58", currency: "VES", symbol: "Bs" },
  { country: "Peru", timezone: "America/Lima", dialCode: "51", currency: "PEN", symbol: "S/" },
  { country: "Ecuador", timezone: "America/Guayaquil", dialCode: "593", currency: "USD", symbol: "US$" },
  { country: "Bolivia", timezone: "America/La_Paz", dialCode: "591", currency: "BOB", symbol: "Bs" },
  { country: "Brazil", timezone: "America/Sao_Paulo", dialCode: "55", currency: "BRL", symbol: "R$" },
  { country: "Argentina", timezone: "America/Argentina/Buenos_Aires", dialCode: "54", currency: "ARS", symbol: "AR$" },
  { country: "Chile", timezone: "America/Santiago", dialCode: "56", currency: "CLP", symbol: "CL$" },
  { country: "Australia", timezone: "Australia/Sydney", dialCode: "61", currency: "AUD", symbol: "A$" },
  { country: "New Zealand", timezone: "Pacific/Auckland", dialCode: "64", currency: "NZD", symbol: "NZ$" },
  { country: "Papua New Guinea", timezone: "Pacific/Port_Moresby", dialCode: "675", currency: "PGK", symbol: "K" },
  { country: "Fiji", timezone: "Pacific/Fiji", dialCode: "679", currency: "FJD", symbol: "FJ$" },
];

/** Every currency in the list above, once each. */
export const CURRENCIES = [...new Set(REGIONS.map((r) => r.currency))];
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
