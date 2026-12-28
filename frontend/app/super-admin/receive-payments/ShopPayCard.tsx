"use client";

// Super admin → Receive payments: the shop's own MoMo number and bank account, which buyers send money to themselves.

import { useState, type FormEvent } from "react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { CONNECTIONS, type Connections } from "../connections";
import { Badge, Card, api, inputClass, primaryButton } from "../ui";

const label = "block text-xs font-semibold text-ink-2";
const NETWORKS = ["MTN Mobile Money", "Telecel Cash", "AT Money", "Airtel Money", "M-Pesa", "Orange Money", "Wave"];

export function ShopPayCard({ data, onSaved }: { data: Connections; onSaved: () => Promise<void> }) {
  const { momo: m, bank: b } = data.shopPay;
  const [momo, setMomo] = useState({ network: m?.network ?? "", number: m?.number ?? "", name: m?.name ?? "" });
  const [bank, setBank] = useState({ bank: b?.bank ?? "", account: b?.account ?? "", name: b?.name ?? "" });
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const on = [m && "MoMo", b && "bank"].filter(Boolean).join(" and ");

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setNote("");
    try {
      await api(CONNECTIONS, { method: "POST", body: JSON.stringify({ action: "shop-pay", momo, bank, password }) });
      setPassword("");
      setNote("Saved. Buyers see it when they order.");
      await onSaved();
    } catch (err) { setNote((err as Error).message); }
    setBusy(false);
  }
  const box = <T extends Record<string, string>>(v: T, set: (v: T) => void, key: keyof T & string, name: string, placeholder: string, extra: Record<string, string> = {}) => (
    <label className={label}>{name}<input value={v[key]} onChange={(e) => set({ ...v, [key]: e.target.value })} placeholder={placeholder} autoComplete="off" className={`${inputClass} mt-1`} {...extra} /></label>
  );

  return (
    <Card
      title="Shop: your own MoMo and bank account"
      action={<span className="flex items-center gap-2"><Badge tone={on ? "green" : "grey"}>{on ? `Buyers can use ${on}` : "Not set"}</Badge><InfoTip label="How this works">Works without Paystack. The buyer sees this number, sends the money and types the transaction ID. You look for the money on your phone or bank and press Money received on the order. With Paystack connected, buyers can also pay online and the order is marked paid by itself. Empty a number to take it away.</InfoTip></span>}
    >
      <form onSubmit={save} className="space-y-4" data-testid="shop-pay">
        <div className="grid items-end gap-3 sm:grid-cols-3">
          {box(momo, setMomo, "network", "MoMo network", "Choose or type", { list: "momo-networks", "data-testid": "momo-network" })}
          {box(momo, setMomo, "number", "MoMo number", "0244 123 456", { inputMode: "tel", "data-testid": "momo-number" })}
          {box(momo, setMomo, "name", "Name on the number", "As the buyer sees it", { "data-testid": "momo-name" })}
          {box(bank, setBank, "bank", "Bank", "Optional", { "data-testid": "bank-name" })}
          {box(bank, setBank, "account", "Account number", "Optional", { "data-testid": "bank-account" })}
          {box(bank, setBank, "name", "Name on the account", "Optional", { "data-testid": "bank-holder" })}
        </div>
        <datalist id="momo-networks">{NETWORKS.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="flex flex-wrap items-end gap-3">
          <label className={`${label} w-full sm:w-64`}><span className="mb-1 block">Your sign-in password</span><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={inputClass} data-testid="shop-pay-password" /></label>
          <button type="submit" disabled={busy || !password} className={primaryButton} data-testid="shop-pay-save">{busy ? "Saving…" : "Save"}</button>
          {note && <p role="status" className="text-sm font-semibold text-ink" data-testid="shop-pay-note">{note}</p>}
        </div>
      </form>
    </Card>
  );
}
