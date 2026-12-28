"use client";

// Super admin → Receive payments: several Mobile Money numbers and bank accounts, and which one gets each kind of money.
// Paystack pays out to them. Below: the latest payments, with the account each one really went to.

import { useState, type FormEvent } from "react";
import { Landmark, Plus, Smartphone, Trash2 } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { money } from "@/app/shop/shopCart";
import { dateTimeText } from "@/lib/dates";
import { CONNECTIONS, type PayAccounts } from "../connections";
import { Badge, Card, api, dangerButton, inputClass, primaryButton, quietButton } from "../ui";

type Bank = { code: string; name: string; type: "momo" | "bank" };
const label = "block text-xs font-semibold text-ink-2";
const EMPTY = { label: "", bank: "", number: "", name: "" };
const post = <T,>(body: Record<string, unknown>) => api<T>(CONNECTIONS, { method: "POST", body: JSON.stringify(body) });

export function PayAccountsCard({ pay, onSaved }: { pay: PayAccounts; onSaved: () => Promise<void> }) {
  const [routes, setRoutes] = useState<Record<string, string> | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState("");
  const [f, setF] = useState(EMPTY);
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [holder, setHolder] = useState<{ ok: boolean; text: string } | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [all, setAll] = useState(false);
  const now = routes ?? pay.routes;
  const changed = pay.kinds.some((k) => (now[k.key] ?? "") !== (pay.routes[k.key] ?? ""));
  const kind = (k: string) => pay.kinds.find((x) => x.key === k)?.label ?? k;
  const gets = (id: string) => pay.kinds.filter((k) => pay.routes[k.key] === id).map((k) => k.label);

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true); setNote(null);
    try {
      await post({ ...body, password });
      setPassword(""); setNote({ ok: true, text: done }); setRoutes(null); setAdding(false); setRemoving(""); setF(EMPTY); setHolder(null);
      await onSaved();
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }
  async function openForm() {
    setAdding(true); setRemoving(""); setNote(null);
    if (banks) return;
    try { setBanks((await post<{ banks: Bank[] }>({ action: "pay-banks" })).banks); } catch (e) { setAdding(false); setNote({ ok: false, text: (e as Error).message }); }
  }
  /** Whose account is it? Asked when the number is typed, so a wrong digit is seen before saving. */
  async function who() {
    setHolder(null);
    if (!f.bank || f.number.replace(/\D/g, "").length < 6) return;
    try { setHolder({ ok: true, text: (await post<{ name: string }>({ action: "pay-check", bank: f.bank, number: f.number })).name }); } catch (e) { setHolder({ ok: false, text: (e as Error).message }); }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF((x) => ({ ...x, [k]: e.target.value })); if (k === "bank" || k === "number") setHolder(null); };
  const passwordBox = (id: string) => <label className={`${label} w-full sm:w-64`}><span className="mb-1 block">Your sign-in password</span><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={inputClass} data-testid={id} /></label>;
  const rows = all ? pay.landed : pay.landed.slice(0, 5);

  return (
    <Card
      title="Where the money goes"
      action={<span className="flex items-center gap-2"><InfoTip label="How this works">Add the Mobile Money numbers and bank accounts you want to be paid on, then choose one for each kind of money. Paystack takes the payment and pays it out to that account, less its own fee. Anything you do not choose goes to your main Paystack account. Every payment is listed here with the account it really went to, as Paystack reports it. Internet bills (ISP) hold the money you must pass on to the provider, so choose that account with care.</InfoTip>{pay.ready && !adding && <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => void openForm()} data-testid="pay-add"><Plus size={14} /> Add an account</button>}</span>}
    >
      <div className="space-y-5" data-testid="pay-accounts">
        {!pay.ready && <p className="text-sm text-muted">Connect your Paystack account above first. Then you can add more numbers and bank accounts here.</p>}
        {note && <p role="status" className={`rounded-lg px-3 py-2 text-sm font-semibold ${note.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`} data-testid="pay-note">{note.text}</p>}

        {adding && (
          <form className="space-y-3 rounded-xl border border-line p-4" onSubmit={(e: FormEvent) => { e.preventDefault(); void run({ action: "pay-add", ...f }, `${f.label} is added. Choose below what it gets.`); }} data-testid="pay-add-form">
            <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={label}>Name for it<input className={`${inputClass} mt-1`} value={f.label} onChange={set("label")} maxLength={40} placeholder="Shop MoMo" required data-testid="pay-label" /></label>
              <label className={label}>Network or bank
                <select className={`${inputClass} mt-1`} value={f.bank} onChange={set("bank")} onBlur={() => void who()} required disabled={!banks} data-testid="pay-bank">
                  <option value="">{banks ? "Choose" : "Loading…"}</option>
                  {(["momo", "bank"] as const).map((t) => { const list = (banks ?? []).filter((b) => b.type === t); return list.length ? <optgroup key={t} label={t === "momo" ? "Mobile Money" : "Banks"}>{list.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}</optgroup> : null; })}
                </select>
              </label>
              <label className={label}>Number<input className={`${inputClass} mt-1`} value={f.number} onChange={set("number")} onBlur={() => void who()} inputMode="numeric" autoComplete="off" placeholder="MoMo or account number" required data-testid="pay-number" />
                {holder?.ok && <span className="mt-1 block text-sm font-bold text-ink" data-testid="pay-holder">{holder.text}</span>}
              </label>
              {holder && !holder.ok && <label className={label}>Name on it<input className={`${inputClass} mt-1`} value={f.name} onChange={set("name")} maxLength={80} required data-testid="pay-name" /><span className="mt-1 block font-normal text-muted">Paystack could not tell us the name. Check the number.</span></label>}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {passwordBox("pay-add-password")}
              <button type="submit" disabled={busy || !password} className={primaryButton} data-testid="pay-add-save">{busy ? "Checking…" : "Add account"}</button>
              <button type="button" className={quietButton} onClick={() => { setAdding(false); setF(EMPTY); setHolder(null); }}>Cancel</button>
            </div>
          </form>
        )}

        {pay.accounts.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pay.accounts.map((a) => (
              <li key={a.id} className="min-w-0 rounded-xl border border-line p-3 text-sm" data-testid="pay-account">
                <div className="flex items-start gap-2">
                  {a.kind === "momo" ? <Smartphone size={18} className="mt-0.5 shrink-0" /> : <Landmark size={18} className="mt-0.5 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-ink">{a.label}</p>
                    <p className="break-words text-ink-2">{a.bank} <span className="font-mono">{a.number}</span></p>
                    <p className="text-xs text-muted">{a.name}{a.checked ? "" : " (name typed by you)"}</p>
                    <p className="mt-1 text-xs font-semibold text-ink-2">{!a.usable ? <span className="text-red-700">Belongs to another Paystack account. Remove it and add it again.</span> : gets(a.id).length ? `Gets: ${gets(a.id).join(", ")}` : "Gets nothing yet"}</p>
                  </div>
                  <button type="button" aria-label={`Remove ${a.label}`} title="Remove" onClick={() => { setRemoving(removing === a.id ? "" : a.id); setAdding(false); setPassword(""); }} className="rounded-lg p-2 text-muted hover:bg-soft" data-testid="pay-remove"><Trash2 size={15} /></button>
                </div>
                {removing === a.id && (
                  <div className="mt-3 space-y-2 border-t border-line-soft pt-3">
                    <p className="text-xs text-ink-2">Remove {a.label}? What it gets goes to your main Paystack account from then on.</p>
                    {passwordBox("pay-remove-password")}
                    <div className="flex gap-2"><button type="button" disabled={busy || !password} className={dangerButton} onClick={() => void run({ action: "pay-remove", id: a.id }, `${a.label} is removed.`)} data-testid="pay-remove-yes">Remove</button><button type="button" className={quietButton} onClick={() => setRemoving("")}>Keep it</button></div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {pay.accounts.some((a) => a.usable) && (
          <form onSubmit={(e) => { e.preventDefault(); void run({ action: "pay-routes", routes: now }, "Saved. New payments go there from now on."); }} data-testid="pay-routes">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {pay.kinds.map((k) => (
                <label key={k.key} className={label} title={k.what}>{k.label}
                  <select className={`${inputClass} mt-1`} value={now[k.key] ?? ""} onChange={(e) => setRoutes({ ...now, [k.key]: e.target.value })} data-testid={`pay-route-${k.key}`}>
                    <option value="">Main account</option>
                    {pay.accounts.filter((a) => a.usable).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {changed && <div className="mt-3 flex flex-wrap items-end gap-2">{passwordBox("pay-routes-password")}<button type="submit" disabled={busy || !password} className={primaryButton} data-testid="pay-routes-save">{busy ? "Saving…" : "Save"}</button><button type="button" className={quietButton} onClick={() => setRoutes(null)}>Cancel</button></div>}
          </form>
        )}

        {pay.landed.length > 0 && (
          <div>
            <h3 className="mb-1 text-sm font-bold text-ink">Latest payments</h3>
            <ul className="divide-y divide-line-soft text-sm" data-testid="pay-landed">
              {rows.map((p) => (
                <li key={p.reference} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <strong className="tabular-nums">{money(p.amount, p.currency)}</strong>
                  <span className="min-w-0 break-words text-ink-2">{kind(p.kind)}: {p.what}</span>
                  <span className="text-xs text-faint">{dateTimeText(p.at)}</span>
                  <span className="sm:ml-auto"><Badge tone={p.account === "Being checked" ? "grey" : p.wanted ? "red" : "green"}>{p.wanted && p.account !== "Being checked" ? `Went to ${p.account}, not ${p.wanted}` : p.account}</Badge></span>
                </li>
              ))}
            </ul>
            {pay.landed.length > 5 && <button type="button" className="mt-1 text-sm font-semibold underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${pay.landed.length}`}</button>}
          </div>
        )}
      </div>
    </Card>
  );
}
