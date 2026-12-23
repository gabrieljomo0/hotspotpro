// What /api/super/connections answers (Receive payments and Message setup). Keys are never in it.
export type Kind = "owner" | "agent" | "installer";
export type Welcome = { sms: boolean; email: boolean; text: string };
type KeyInfo = { connected: boolean; source: "saved" | "server" | null; last4: string; at: string | null };
export type Connections = {
  paystack: KeyInfo & { live: boolean };
  price: { monthly: number; chosen: boolean; currency: string };
  charging: boolean;
  sms: { enabled: boolean; gateway: string; senderId: string; saved: Record<string, { username: string; last4: string }> };
  email: KeyInfo & { from: string };
  welcome: Record<Kind, Welcome>;
  welcomeDefaults: Record<Kind, string>;
  groups: Record<Kind, boolean>;
};
export const CONNECTIONS = "/api/super/connections";
