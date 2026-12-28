// Receiving accounts: the super admin's Mobile Money numbers and bank accounts, and which one gets each kind of
// money (subscriptions, courses, shop orders...). Every account is a "subaccount" inside the platform's own Paystack
// account: Paystack takes the payment and pays it out to that number or bank. A kind of money without a choice goes
// to the main Paystack account, as before.
//
// Every successful payment is written down with the account it really went to (Paystack's own record of the payment),
// so money that did not go where it was sent is seen.

import crypto from "node:crypto";
import { billingCurrency, paystack, paystackEnabled, paystackKey } from "./billing";
import { addAudit, platformSettings, setPlatformSettings, type PayAccountRecord, type PayLandedRecord } from "./store";

export const MONEY_KINDS = [
  { key: "subscription", label: "Subscriptions", what: "What businesses pay for HotspotPro" },
  { key: "extras", label: "Add-ons", what: "Site blocking, SMS and one-time extras" },
  { key: "course", label: "Courses", what: "Learners paying for a course" },
  { key: "shop", label: "Shop", what: "Orders paid online" },
  { key: "isp", label: "ISP bills", what: "Internet bills and your fee on them" },
] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number]["key"];

const MAX_ACCOUNTS = 20, KEEP_LANDED = 300;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Accounts belong to one Paystack account: this says which key they were made or checked with, without holding it. */
const keyTag = () => crypto.createHash("sha256").update(`pay-accounts:${paystackKey()}`).digest("hex").slice(0, 16);

const accounts = () => platformSettings().payAccounts ?? [];
const routes = () => platformSettings().payRoutes ?? {};
const usable = (a: PayAccountRecord) => a.keyTag === keyTag();
const chosen = (kind: MoneyKind) => { const id = routes()[kind]; return id ? accounts().find((a) => a.id === id && usable(a)) : undefined; };

/**
 * Starts a payment at Paystack (checkout page, phone prompt or automatic charge), for the account chosen for this
 * kind of money. If Paystack refuses that account, the payment still goes ahead into the main account, and the super
 * admin is told: a buyer is never turned away because of it.
 */
export async function takePayment(path: string, kind: MoneyKind, body: Record<string, unknown> & { metadata: Record<string, unknown> }) {
  const to = chosen(kind);
  if (!to) return paystack(path, { method: "POST", body });
  // The account pays Paystack's fee out of the money it gets; the main account is not charged for it.
  const first = await paystack(path, { method: "POST", body: { ...body, subaccount: to.code, bearer: "subaccount", metadata: { ...body.metadata, payTo: to.id } } });
  if (first.ok || first.data.status || !/sub-?account|split|bearer/i.test(first.message)) return first;
  addAudit({ type: "billing", text: `Paystack did not accept the account "${to.label}" (${first.message.slice(0, 120)}). The payment was sent to the main Paystack account instead.`, actor: "paystack" });
  return paystack(path, { method: "POST", body: { ...body, metadata: { ...body.metadata, payTo: to.id } } });
}

type LandedTx = { status?: string; reference?: string; amount?: number; currency?: string; metadata?: unknown; subaccount?: unknown };
/** Writes down where a successful payment went. True the first time this payment is seen. */
export function noteLanded(kind: MoneyKind, tx: LandedTx, what: string): boolean {
  if (tx.status !== "success" || !tx.reference) return false;
  const list = platformSettings().payLanded ?? [];
  if (list.some((p) => p.reference === tx.reference)) return false;
  const meta = (typeof tx.metadata === "string" ? (() => { try { return JSON.parse(tx.metadata as string); } catch { return {}; } })() : tx.metadata ?? {}) as { payTo?: string };
  const code = (tx.subaccount as { subaccount_code?: string } | null | undefined)?.subaccount_code;
  const got = code ? accounts().find((a) => a.code === code) : undefined;
  const wanted = meta.payTo ? accounts().find((a) => a.id === meta.payTo) : undefined;
  // Paystack's own message may leave the account out: then it is asked, and the row filled in.
  const unsure = !!meta.payTo && tx.subaccount === undefined;
  if (unsure) void confirmLanded(tx.reference).catch(() => undefined);
  const row: PayLandedRecord = {
    reference: tx.reference, at: new Date().toISOString(), kind, what: text(what, 120), amount: Math.round(Number(tx.amount) || 0) / 100, currency: tx.currency ?? billingCurrency(),
    account: unsure ? "Being checked" : got?.label ?? (code ? "Another Paystack subaccount" : "Main Paystack account"),
    ...(meta.payTo && got?.id !== meta.payTo ? { wanted: wanted?.label ?? "a removed account" } : {}),
  };
  setPlatformSettings({ payLanded: [row, ...list].slice(0, KEEP_LANDED) });
  if (!unsure) tellWrong(row);
  return true;
}
function tellWrong(row: PayLandedRecord) {
  if (row.wanted) addAudit({ type: "billing", text: `Payment ${row.reference} (${row.currency} ${row.amount}) went to ${row.account}, not to "${row.wanted}".`, actor: "paystack" });
}
async function confirmLanded(reference: string) {
  const r = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!r.ok) return;
  const code = (r.data.subaccount as { subaccount_code?: string } | null | undefined)?.subaccount_code;
  const got = code ? accounts().find((a) => a.code === code)?.label ?? "Another Paystack subaccount" : "Main Paystack account";
  const list = platformSettings().payLanded ?? [], old = list.find((p) => p.reference === reference);
  if (!old) return;
  const row: PayLandedRecord = { ...old, account: got, wanted: old.wanted === got ? undefined : old.wanted };
  setPlatformSettings({ payLanded: list.map((p) => (p.reference === reference ? row : p)) });
  tellWrong(row);
}

/** Super admin: the accounts, what goes where, and the latest payments with the account each one went to. */
export function payAccountsView() {
  return {
    ready: paystackEnabled(), currency: billingCurrency(), kinds: MONEY_KINDS,
    accounts: accounts().map((a) => ({ id: a.id, label: a.label, kind: a.kind, bank: a.bank, number: a.number, name: a.name, checked: a.checked === true, usable: usable(a) })),
    routes: Object.fromEntries(MONEY_KINDS.map((k) => [k.key, chosen(k.key)?.id ?? ""])) as Record<MoneyKind, string>,
    landed: (platformSettings().payLanded ?? []).slice(0, 30),
  };
}

type Bank = { code: string; name: string; type: "momo" | "bank" };
let banks: { at: number; key: string; list: Bank[] } | null = null;
/** The Mobile Money networks and banks Paystack can pay out to, in the platform's currency. */
export async function payoutBanks(): Promise<{ banks: Bank[] } | { error: string }> {
  if (!paystackEnabled()) return { error: "Connect your Paystack account first." };
  const key = `${billingCurrency()}|${keyTag()}`;
  if (banks && banks.key === key && Date.now() - banks.at < 3600_000) return { banks: banks.list };
  const [all, momo] = await Promise.all([paystack(`/bank?currency=${billingCurrency()}&perPage=100`), paystack(`/bank?currency=${billingCurrency()}&type=mobile_money&perPage=100`)]);
  if (!all.ok && !momo.ok) return { error: all.message };
  const list = new Map<string, Bank>();
  for (const raw of [...(Array.isArray(momo.data) ? momo.data : []), ...(Array.isArray(all.data) ? all.data : [])] as { code?: unknown; name?: unknown; type?: unknown; active?: unknown }[]) {
    if (typeof raw.code !== "string" || typeof raw.name !== "string" || raw.active === false || list.has(raw.code)) continue;
    list.set(raw.code, { code: raw.code, name: text(raw.name, 80), type: String(raw.type ?? "").startsWith("mobile_money") ? "momo" : "bank" });
  }
  if (!list.size) return { error: "Paystack did not send its list of networks and banks. Try again in a minute." };
  banks = { at: Date.now(), key, list: [...list.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  return { banks: banks.list };
}

async function readAccount(v: Record<string, unknown>): Promise<{ bank: Bank; number: string } | { error: string }> {
  const got = await payoutBanks();
  if ("error" in got) return got;
  const bank = got.banks.find((b) => b.code === v.bank);
  if (!bank) return { error: "Choose the network or bank." };
  const number = text(v.number, 40).replace(/[\s-]/g, "");
  if (!/^[0-9]{6,20}$/.test(number)) return { error: bank.type === "momo" ? "Type the MoMo number as you dial it, like 0244123456." : "That account number does not look right." };
  return { bank, number };
}

/** Whose account is it? Asked from Paystack, so a wrong digit is seen before any money goes there. */
export async function whoseAccount(v: Record<string, unknown>): Promise<{ name: string } | { error: string }> {
  const a = await readAccount(v);
  if ("error" in a) return a;
  const r = await paystack(`/bank/resolve?account_number=${a.number}&bank_code=${encodeURIComponent(a.bank.code)}`);
  const name = text(r.data.account_name, 100);
  return r.ok && name ? { name } : { error: r.message || "Paystack could not find that account." };
}

/** Adds an account: Paystack is asked to pay out to it (nothing is sent now). */
export async function addPayAccount(v: Record<string, unknown>): Promise<{ account: PayAccountRecord } | { error: string }> {
  const a = await readAccount(v);
  if ("error" in a) return a;
  const label = text(v.label, 40);
  if (!label) return { error: "Give the account a name, like Shop MoMo." };
  const list = accounts();
  if (list.length >= MAX_ACCOUNTS) return { error: `You can keep up to ${MAX_ACCOUNTS} accounts.` };
  if (list.some((x) => x.label.toLowerCase() === label.toLowerCase())) return { error: "You already have an account with that name." };
  if (list.some((x) => usable(x) && x.bankCode === a.bank.code && x.number === a.number)) return { error: "That account is already in your list." };
  const who = await whoseAccount(v);
  const holder = "name" in who ? who.name : text(v.name, 80);
  if (!holder) return { error: "Paystack could not tell whose account it is. Check the number, then type the name on it." };
  const r = await paystack("/subaccount", { method: "POST", body: { business_name: `HotspotPro ${label}`, settlement_bank: a.bank.code, account_number: a.number, percentage_charge: 0, description: `HotspotPro: ${label}` } });
  const code = r.data.subaccount_code;
  if (!r.ok || typeof code !== "string") return { error: r.message || "Paystack did not accept that account." };
  const account: PayAccountRecord = {
    id: `pa_${crypto.randomBytes(5).toString("hex")}`, label, kind: a.bank.type, bankCode: a.bank.code, bank: a.bank.name, number: a.number, name: holder,
    checked: "name" in who || undefined, code, keyTag: keyTag(), createdAt: new Date().toISOString(),
  };
  setPlatformSettings({ payAccounts: [...accounts(), account] });
  return { account };
}

/** Takes an account out of the list. What went to it goes to the main Paystack account again. */
export function removePayAccount(id: unknown): { label: string } | { error: string } {
  const a = accounts().find((x) => x.id === id);
  if (!a) return { error: "That account is no longer in the list." };
  setPlatformSettings({ payAccounts: accounts().filter((x) => x.id !== id), payRoutes: Object.fromEntries(Object.entries(routes()).filter(([, to]) => to !== id)) });
  return { label: a.label };
}

/** Which account gets each kind of money. "" is the main Paystack account. */
export function savePayRoutes(v: unknown): { words: string } | { error: string } {
  const input = (v ?? {}) as Record<string, unknown>, next: Record<string, string> = {}, words: string[] = [];
  for (const k of MONEY_KINDS) {
    const id = input[k.key] === undefined ? routes()[k.key] ?? "" : input[k.key];
    if (!id) { words.push(`${k.label}: main account`); continue; }
    const a = accounts().find((x) => x.id === id);
    if (!a) return { error: "One of those accounts is no longer in the list." };
    if (!usable(a)) return { error: `"${a.label}" belongs to another Paystack account. Add it again first.` };
    next[k.key] = a.id;
    words.push(`${k.label}: ${a.label}`);
  }
  setPlatformSettings({ payRoutes: next });
  return { words: words.join(", ") };
}

/** After a new Paystack key: keep the accounts that key also knows (the same Paystack account with a new key). */
export async function recheckPayAccounts() {
  for (const a of accounts()) {
    if (usable(a)) continue;
    const r = await paystack(`/subaccount/${encodeURIComponent(a.code)}`);
    if (r.ok && r.data.subaccount_code === a.code) setPlatformSettings({ payAccounts: accounts().map((x) => (x.id === a.id ? { ...x, keyTag: keyTag() } : x)) });
  }
}
