// The Mobile Money companies people use in each country (names as in lib/regions.ts), the most used first.
// Only for choosing where money should be sent: a country or company that is missing is typed by hand.

const NETWORKS: Record<string, string[]> = {
  Ghana: ["MTN Mobile Money", "Telecel Cash", "AirtelTigo Money"],
  Nigeria: ["OPay", "PalmPay", "Moniepoint", "MTN MoMo", "Airtel SmartCash"],
  Kenya: ["M-PESA", "Airtel Money", "T-Kash"],
  Uganda: ["MTN MoMo", "Airtel Money"],
  Tanzania: ["M-Pesa", "Mixx by Yas (Tigo Pesa)", "Airtel Money", "HaloPesa"],
  Rwanda: ["MTN MoMo", "Airtel Money"],
  Burundi: ["Lumicash", "EcoCash"],
  Ethiopia: ["telebirr", "M-PESA", "CBE Birr"],
  "South Sudan": ["MTN MoMo", "m-GURUSH"],
  Somalia: ["EVC Plus", "ZAAD", "Sahal", "e-Dahab"],
  Zambia: ["MTN MoMo", "Airtel Money", "Zamtel Money"],
  Malawi: ["Airtel Money", "TNM Mpamba"],
  Mozambique: ["M-Pesa", "e-Mola", "mKesh"],
  Zimbabwe: ["EcoCash", "OneMoney", "InnBucks"],
  Botswana: ["Orange Money", "MyZaka"],
  Namibia: ["MTC Maris"],
  Lesotho: ["M-Pesa", "EcoCash"],
  Eswatini: ["MTN MoMo", "e-Mali"],
  Angola: ["Unitel Money", "Afrimoney"],
  "DR Congo": ["M-Pesa", "Orange Money", "Airtel Money", "Afrimoney"],
  Congo: ["MTN MoMo", "Airtel Money"],
  Cameroon: ["MTN MoMo", "Orange Money"],
  Gabon: ["Airtel Money", "Moov Money"],
  Chad: ["Airtel Money", "Moov Money"],
  "Central African Republic": ["Orange Money"],
  "Côte d'Ivoire": ["Orange Money", "Wave", "MTN MoMo", "Moov Money"],
  Senegal: ["Wave", "Orange Money", "Mixx by Yas (Free Money)"],
  Mali: ["Orange Money", "Moov Money", "Wave"],
  "Burkina Faso": ["Orange Money", "Moov Money", "Wave"],
  Niger: ["Airtel Money", "Moov Money"],
  Togo: ["Mixx by Yas (T-Money)", "Moov Money (Flooz)"],
  Benin: ["MTN MoMo", "Moov Money", "Celtiis Cash"],
  Guinea: ["Orange Money", "MTN MoMo"],
  "Sierra Leone": ["Orange Money", "Afrimoney"],
  Liberia: ["MTN MoMo", "Orange Money"],
  "The Gambia": ["Wave", "Afrimoney", "QMoney"],
  Mauritania: ["Bankily", "Masrvi", "Sedad"],
  Morocco: ["Orange Money", "inwi money"],
  Egypt: ["Vodafone Cash", "Orange Cash", "e& cash", "WE Pay"],
  Madagascar: ["MVola", "Orange Money", "Airtel Money"],
  Mauritius: ["Juice", "my.t money"],
  India: ["UPI"],
  Pakistan: ["Easypaisa", "JazzCash"],
  Bangladesh: ["bKash", "Nagad", "Rocket"],
  Nepal: ["eSewa", "Khalti"],
  Indonesia: ["GoPay", "OVO", "DANA"],
  Philippines: ["GCash", "Maya"],
  Malaysia: ["Touch 'n Go eWallet"],
  Thailand: ["PromptPay", "TrueMoney"],
  Vietnam: ["MoMo", "ZaloPay"],
  Myanmar: ["KBZPay", "Wave Money"],
  Cambodia: ["Wing", "ABA"],
  Haiti: ["MonCash", "NatCash"],
  Colombia: ["Nequi", "Daviplata"],
  Peru: ["Yape", "Plin"],
  Brazil: ["Pix"],
  "Papua New Guinea": ["CellMoni"],
  Fiji: ["M-PAiSA"],
};

export const BANK = "Bank account";
export const OTHER = "Another Mobile Money company";
/** The Mobile Money companies of a country; empty when we know none there. */
export const momoNetworks = (country: string): string[] => NETWORKS[country] ?? [];
/** Everything someone in this country can be paid on. */
export const payoutChoices = (country: string) => [...momoNetworks(country), BANK, OTHER];

/** How WiFi customers pay on the login page, in the countries where online payment works (backend payments.ts). */
const ONLINE: Record<string, string> = {
  Ghana: "MTN, Telecel or AirtelTigo",
  Kenya: "M-PESA or Airtel Money",
  "Côte d'Ivoire": "MTN, Orange Money or Wave",
  Nigeria: "a one-time bank account to pay into",
  "South Africa": "Capitec Pay",
};
export const onlinePayWith = (country: string): string | null => ONLINE[country] ?? null;
