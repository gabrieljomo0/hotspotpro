// What /api/super/connections answers (Receive payments and Message setup). Keys are never in it.
export type Kind = "owner" | "agent" | "installer";
export type Welcome = { sms: boolean; email: boolean; text: string };
type KeyInfo = { connected: boolean; source: "saved" | "server" | null; last4: string; at: string | null };
export type ExtraKey = "remote" | "balancing" | "brand" | "wishes";
export type Pricing = {
  percentOn: boolean; percentRate: number; flatOn: boolean; flatPrice: number; flatPriceSet: boolean;
  smsPercent: number; smsMonthly: number; extras: Record<ExtraKey, number>; extraNames: { key: ExtraKey; label: string }[]; currency: string;
};
export type Connections = {
  paystack: KeyInfo & { live: boolean };
  price: { monthly: number; chosen: boolean; currency: string };
  pricing: Pricing;
  charging: boolean;
  /** Where shop buyers send money themselves. */
  shopPay: { momo?: { network: string; number: string; name: string }; bank?: { bank: string; account: string; name: string } };
  sms: { enabled: boolean; gateway: string; senderId: string; saved: Record<string, { username: string; last4: string }> };
  email: KeyInfo & { from: string };
  ai: KeyInfo & { on: boolean };
  welcome: Record<Kind, Welcome>;
  welcomeDefaults: Record<Kind, string>;
  groups: Record<Kind, boolean>;
};
export const CONNECTIONS = "/api/super/connections";
