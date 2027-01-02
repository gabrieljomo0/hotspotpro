// What /api/super/connections answers (Receive payments and Message setup). Keys are never in it.
export type Kind = "owner" | "agent" | "installer" | "applicant" | "learner" | "customer";
export type WhatsAppUse = "signup" | "welcome" | "voucher";
export type Welcome = { sms: boolean; email: boolean; text: string };
type KeyInfo = { connected: boolean; source: "saved" | "server" | null; last4: string; at: string | null };
export type ExtraKey = "remote" | "balancing" | "brand" | "wishes";
export type Pricing = {
  percentOn: boolean; percentRate: number; flatOn: boolean; flatPrice: number; flatPriceSet: boolean;
  smsPercent: number; smsMonthly: number; extras: Record<ExtraKey, number>; extraNames: { key: ExtraKey; label: string }[]; currency: string;
};
export type PayAccounts = {
  ready: boolean; currency: string; kinds: { key: string; label: string; what: string }[];
  accounts: { id: string; label: string; kind: "momo" | "bank"; bank: string; number: string; name: string; checked: boolean; usable: boolean }[];
  routes: Record<string, string>;
  landed: { reference: string; at: string; kind: string; what: string; amount: number; currency: string; account: string; wanted?: string }[];
};
export type Connections = {
  paystack: KeyInfo & { live: boolean };
  price: { monthly: number; chosen: boolean; currency: string };
  pricing: Pricing;
  charging: boolean;
  /** Where shop buyers send money themselves. */
  shopPay: { momo?: { network: string; number: string; name: string }; bank?: { bank: string; account: string; name: string } };
  /** Receiving accounts and which one gets each kind of money. */
  payAccounts: PayAccounts;
  sms: { enabled: boolean; gateway: string; senderId: string; saved: Record<string, { username: string; last4: string }> };
  email: KeyInfo & { from: string };
  ai: KeyInfo & { on: boolean };
  welcome: Record<Kind, Welcome>;
  welcomeDefaults: Record<Kind, string>;
  /** Is there a WhatsApp group link; null = this kind has no group. */
  groups: Record<Kind, boolean | null>;
  textBuyers: boolean;
  /** Texts to business owners the platform sends when a business has no SMS company of its own. */
  ownerTexts: { daily: number; texts: { key: string; label: string; about: string; on: boolean }[]; /** Each automatic text: the switch it belongs to, its words, the first wording and what can be filled in. */ words: { key: string; of: string; when: string; text: string; first: string; fields: string[] }[] };
  smsSale: {
    bundles: { id: string; sms: number; price: number }[]; holders: { id: string; name: string; left: number; added: number }[];
    currency: string; businesses: { id: string; name: string }[];
  };
  whatsapp: KeyInfo & {
    org: string; on: boolean; inbox: string; inboxName: string; alsoSms: boolean;
    templates: Partial<Record<WhatsAppUse, { id: string; name: string; fields: string[] }>>;
    uses: Record<WhatsAppUse, Record<string, string>>;
  };
};
export const CONNECTIONS = "/api/super/connections";
