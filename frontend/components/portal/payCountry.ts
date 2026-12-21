// Outside Ghana, how customers pay on the WiFi login page (sent by the server in the portal config:
// Kenya M-PESA / Airtel Money, Côte d'Ivoire MTN / Orange / Wave, Nigeria bank transfer, South Africa
// Capitec Pay). Null means Ghana: the Mobile Money network is worked out from the number.
// Kept outside React, like the currency, so the plain phone helpers can read it.

export type PayFlow = "momo" | "transfer" | "capitec";
export type PayMethod = { id: string; name: string; shortName: string };
export type PayCountry = { country: string; dialCode: string; currency: string; flow: PayFlow; methods: PayMethod[] };
export type TransferDetails = { bank: string; accountNumber: string; accountName: string; amount: number; expiresAt: string | null; narration?: string };

let current: PayCountry | null = null;

export function setPayCountry(value: unknown) {
  const v = value as PayCountry | null;
  current = v && typeof v.dialCode === "string" && Array.isArray(v.methods) && v.methods.length > 0 ? v : null;
}

export function payCountry(): PayCountry | null {
  return current;
}
