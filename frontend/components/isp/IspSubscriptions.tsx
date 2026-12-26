"use client";

// ISP subscription (Starlink by default): add your account, see when it is due, and pay it with Mobile
// Money (MTN, Telecel, AirtelTigo) or a card. Used on /isp (anyone, through a private link kept in this
// browser) and on the business dashboard (the business's own). HotspotPro adds a small fee and pays the
// provider for you.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Pencil, Plus, Satellite, Smartphone, Trash2, X } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { currencyLabel, platformMoney, usePlatformCurrency } from "@/lib/platformMoney";
import { dayText } from "@/lib/dates";

export type IspInfo = { on: boolean; landing: boolean; feePercent: number; providers: { id: string; name: string }[]; currency: string; payOnline: boolean };
export type IspSub = {
  id: string; key: string; providerId: string; provider: string; accountNumber: string; accountEmail: string; label: string;
  name: string; phone: string; email: string; monthlyBill: number; paidUntil: string; daysLeft: number; status: "paid" | "due" | "overdue";
  autoRenew: boolean; months: number; method: { label: string; reusable: boolean } | null; momoPhone: string; lastResult: string;
  feePercent: number; currency: string;
  payments: { reference: string; at: string; months: number; bill: number; fee: number; total: number; channel: string; auto: boolean; forwarded: boolean }[];
};

const SAVED = "hotspotpro:isp-subs";
const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";
export const ghs = (n: number) => platformMoney(n);
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function priceFor(bill: number, months: number, pct: number) {
  const b = r2(bill * months);
  const fee = r2((b * pct) / 100);
  return { bill: b, fee, total: r2(b + fee) };
}
const nice = (iso: string) => dayText(`${iso}T00:00:00Z`, { timeZone: "UTC" });

function network(phone: string) {
  let p = phone.replace(/[^0-9]/g, "");
  if (p.startsWith("233")) p = "0" + p.slice(3);
  if (p.length !== 10) return "";
  const prefix = p.slice(0, 3);
  if (["024", "025", "053", "054", "055", "059"].includes(prefix)) return "MTN MoMo";
  if (["020", "050"].includes(prefix)) return "Telecel Cash";
  if (["026", "027", "056", "057"].includes(prefix)) return "AirtelTigo Money";
  return "";
}

async function call<T = Record<string, unknown>>(method: string, url: string, body?: unknown) {
  const r = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  const json = ((await r?.json().catch(() => ({}))) ?? {}) as T & { message?: string };
  return { ok: !!r?.ok, json };
}

// ---- links kept in this browser (anyone without an account) ----
function savedLinks(): { id: string; k: string }[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x?.id === "string" && typeof x?.k === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
}
function keepLink(id: string, k: string) {
  localStorage.setItem(SAVED, JSON.stringify([{ id, k }, ...savedLinks().filter((x) => x.id !== id)].slice(0, 20)));
}
function dropLink(id: string) {
  localStorage.setItem(SAVED, JSON.stringify(savedLinks().filter((x) => x.id !== id)));
}

// ---- add / edit ----
function SubForm({ info, sub, onSaved, onCancel }: { info: IspInfo; sub?: IspSub; onSaved: (s: IspSub) => void; onCancel: () => void }) {
  const [d, setD] = useState({
    providerId: sub?.providerId ?? info.providers[0]?.id ?? "starlink", accountNumber: sub?.accountNumber ?? "", accountEmail: sub?.accountEmail ?? "",
    label: sub?.label ?? "", name: sub?.name ?? "", phone: sub?.phone ?? "", email: sub?.email ?? "",
    monthlyBill: sub ? String(sub.monthlyBill) : "", paidUntil: sub?.paidUntil ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<typeof d>) => setD((x) => ({ ...x, ...patch }));
  const provider = info.providers.find((p) => p.id === d.providerId)?.name ?? "Starlink";

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = { ...d, monthlyBill: Number(d.monthlyBill) };
    const { ok, json } = sub
      ? await call<{ sub: IspSub }>("PUT", "/api/isp/subscription", { ...body, id: sub.id, k: sub.key })
      : await call<{ sub: IspSub }>("POST", "/api/isp/subscription", body);
    setBusy(false);
    if (ok && json.sub) onSaved(json.sub);
    else setError(json.message || "Could not save. Try again.");
  }

  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2" data-testid="isp-form">
      {info.providers.length > 1 && (
        <label className="text-sm font-semibold sm:col-span-2">Internet provider
          <select className={`${field} mt-1`} value={d.providerId} onChange={(e) => set({ providerId: e.target.value })}>
            {info.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      <label className="text-sm font-semibold">
        <span className="flex items-center gap-1">{provider} account number <InfoTip>{`In the ${provider} app: Account (top right) → the number under your name, like ACC-1234567-12345-6.`}</InfoTip></span>
        <input className={`${field} mt-1`} value={d.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} placeholder="ACC-…" data-testid="isp-account" required />
      </label>
      <label className="text-sm font-semibold">{provider} account email
        <input type="email" className={`${field} mt-1`} value={d.accountEmail} onChange={(e) => set({ accountEmail: e.target.value })} placeholder="The email you sign in to it with" data-testid="isp-account-email" />
      </label>
      <label className="text-sm font-semibold">
        <span className="flex items-center gap-1">Monthly bill ({currencyLabel()}) <InfoTip>{`What ${provider} charges you each month, as on your ${provider} app or invoice.`}</InfoTip></span>
        <input type="number" min={1} step="0.01" className={`${field} mt-1`} value={d.monthlyBill} onChange={(e) => set({ monthlyBill: e.target.value })} data-testid="isp-bill" required />
      </label>
      <label className="text-sm font-semibold">Next bill date
        <input type="date" className={`${field} mt-1`} value={d.paidUntil} onChange={(e) => set({ paidUntil: e.target.value })} data-testid="isp-date" required />
      </label>
      <label className="text-sm font-semibold">Your name
        <input className={`${field} mt-1`} value={d.name} onChange={(e) => set({ name: e.target.value })} data-testid="isp-name" required />
      </label>
      <label className="text-sm font-semibold">
        <span className="flex items-center gap-1">Phone <InfoTip>Reminders come to this number by text before your bill is due.</InfoTip></span>
        <input inputMode="tel" className={`${field} mt-1`} value={d.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="0241234567" data-testid="isp-phone" required />
      </label>
      <label className="text-sm font-semibold">Your email (optional)
        <input type="email" className={`${field} mt-1`} value={d.email} onChange={(e) => set({ email: e.target.value })} />
      </label>
      <label className="text-sm font-semibold">A name for it (optional)
        <input className={`${field} mt-1`} value={d.label} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Shop Starlink" />
      </label>
      {error && <p className="text-sm font-semibold text-red-600 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={busy} className="h-11 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60" data-testid="isp-save">
          {busy ? "Saving…" : sub ? "Save" : `Add my ${provider}`}
        </button>
        <button type="button" onClick={onCancel} className="h-11 rounded-xl border border-line px-5 text-sm font-bold text-ink-2">Cancel</button>
      </div>
    </form>
  );
}

// ---- paying ----
type MomoState = { reference: string; status: "prompt" | "otp" | "paid" | "failed"; message: string };

function PayDialog({ sub, info, returnTo, onClose, onPaid }: { sub: IspSub; info: IspInfo; returnTo: string; onClose: () => void; onPaid: () => void }) {
  const [months, setMonths] = useState(sub.months || 1);
  const [autoRenew, setAutoRenew] = useState(sub.autoRenew);
  const [phone, setPhone] = useState(sub.momoPhone || sub.phone);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState<"" | "momo" | "card" | "otp">("");
  const [error, setError] = useState("");
  const [momo, setMomo] = useState<MomoState | null>(null);
  const tries = useRef(0);
  const p = priceFor(sub.monthlyBill, months, info.feePercent);
  const net = network(phone);
  const ids = { id: sub.id, k: sub.key };

  const reference = momo?.status === "prompt" ? momo.reference : "";
  useEffect(() => {
    if (!reference) return;
    tries.current = 0;
    const timer = window.setInterval(async () => {
      tries.current += 1;
      const { ok, json } = await call<MomoState>("GET", `/api/isp/pay?id=${sub.id}&k=${sub.key}&reference=${encodeURIComponent(reference)}`);
      if (ok && json.status && json.status !== "prompt") setMomo(json);
      else if (tries.current >= 45) setMomo({ reference, status: "failed", message: "We did not get your approval in time. If no prompt came up, dial *170# (MTN) and check Approvals, or try again." });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [reference, sub.id, sub.key]);
  useEffect(() => {
    if (momo?.status === "paid") onPaid();
  }, [momo?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function sendPrompt(e: FormEvent) {
    e.preventDefault();
    if (!net) return setError("Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567.");
    setBusy("momo");
    setError("");
    const { ok, json } = await call<MomoState>("POST", "/api/isp/pay", { ...ids, months, autoRenew, method: "momo", phone });
    setBusy("");
    if (ok && json.status) setMomo(json);
    else setError(json.message || "Could not send the payment prompt. Try again.");
  }
  async function sendCode(e: FormEvent) {
    e.preventDefault();
    if (!momo) return;
    setBusy("otp");
    const { ok, json } = await call<MomoState>("PUT", "/api/isp/pay", { ...ids, reference: momo.reference, otp });
    setBusy("");
    if (ok && json.status) setMomo(json);
    else setError(json.message || "That code was not accepted.");
  }
  async function card() {
    setBusy("card");
    setError("");
    const { ok, json } = await call<{ url?: string }>("POST", "/api/isp/pay", { ...ids, months, autoRenew, method: "card", returnTo });
    if (ok && json.url) {
      window.location.href = json.url;
      return;
    }
    setBusy("");
    setError(json.message || "Could not open Paystack. Try again.");
  }

  let body;
  if (momo?.status === "paid") {
    body = (
      <div className="space-y-4 text-center" data-testid="isp-paid">
        <CheckCircle2 size={48} className="mx-auto text-emerald-500" />
        <p className="text-base font-bold">Payment received</p>
        <p className="text-sm text-muted">{momo.message} We pay {sub.provider} for you and text you when it is done.</p>
        <button type="button" onClick={onClose} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary">Done</button>
      </div>
    );
  } else if (momo?.status === "prompt") {
    body = (
      <div className="space-y-4 text-center" data-testid="isp-waiting">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-tint">
          <Smartphone size={30} />
          <Loader2 size={64} className="absolute inset-0 animate-spin text-faint" />
        </div>
        <p className="text-base font-bold">Check your phone</p>
        <p className="text-sm text-ink-2">A prompt for <b>{ghs(p.total)}</b> was sent to <b>{phone}</b>. Enter your MoMo PIN on the phone to approve.</p>
        <button type="button" onClick={() => setMomo(null)} className="text-sm font-semibold text-muted underline">Use another number</button>
      </div>
    );
  } else if (momo?.status === "otp") {
    body = (
      <form onSubmit={sendCode} className="space-y-4">
        <p className="text-sm text-ink-2">{momo.message}</p>
        <input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoFocus placeholder="Code" className={field} />
        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
        <button type="submit" disabled={busy === "otp" || !otp.trim()} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-60">
          {busy === "otp" ? "Checking…" : "Confirm payment"}
        </button>
      </form>
    );
  } else {
    body = (
      <form onSubmit={sendPrompt} className="space-y-4">
        {momo?.status === "failed" && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" data-testid="isp-failed">{momo.message}</p>}
        <label className="block text-sm font-semibold">How many months?
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className={`${field} mt-1`} data-testid="isp-months">
            {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m} month{m === 1 ? "" : "s"}</option>)}
          </select>
        </label>
        <div className="rounded-xl bg-soft px-4 py-3 text-sm" data-testid="isp-breakdown">
          <div className="flex justify-between"><span>{sub.provider} bill ({months} × {ghs(sub.monthlyBill)})</span><span>{ghs(p.bill)}</span></div>
          <div className="flex justify-between text-muted"><span className="flex items-center gap-1">HotspotPro fee ({info.feePercent}%) <InfoTip>{`For paying ${sub.provider} for you, reminding you and renewing it.`}</InfoTip></span><span>{ghs(p.fee)}</span></div>
          <div className="mt-1 flex justify-between border-t border-line pt-1 text-base font-black"><span>Total</span><span data-testid="isp-total">{ghs(p.total)}</span></div>
        </div>
        <label className="block text-sm font-semibold">Mobile Money number
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0241234567" className={`${field} mt-1`} data-testid="isp-momo-phone" />
          <span className="mt-1 block text-xs font-normal text-faint">{net ? `${net}: the PIN prompt comes to this phone.` : "MTN, Telecel or AirtelTigo."}</span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line px-4 py-3 text-sm">
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="mt-0.5 h-4 w-4" data-testid="isp-auto" />
          <span>
            <span className="block font-semibold">Renew automatically</span>
            <span className="text-xs text-muted">2 days before each bill we charge the same card or wallet again. If it fails, we keep reminding you until you pay.</span>
          </span>
        </label>
        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!!busy} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60" data-testid="isp-pay-momo">
            {busy === "momo" ? "Sending prompt…" : `Pay ${ghs(p.total)} with MoMo`}
          </button>
          <button type="button" onClick={card} disabled={!!busy} className="rounded-xl border border-line-strong px-5 py-2.5 text-sm font-bold hover:bg-soft disabled:opacity-60" data-testid="isp-pay-card">
            {busy === "card" ? "Opening…" : "Visa, Mastercard or other"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-label={`Pay ${sub.provider}`} className="max-h-[92vh] w-full max-w-md overflow-auto rounded-2xl bg-surface p-6 shadow-2xl" onClick={(e) => e.stopPropagation()} data-testid="isp-pay-dialog">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">Pay {sub.label || sub.provider}</h3>
            <p className="text-sm text-muted">{sub.accountNumber}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-faint hover:text-ink-2"><X size={18} /></button>
        </div>
        {body}
      </div>
    </div>
  );
}

// ---- one subscription ----
function SubCard({ sub, info, onPay, onEdit, onRemove, onAuto }: { sub: IspSub; info: IspInfo; onPay: () => void; onEdit: () => void; onRemove: () => void; onAuto: (on: boolean) => void }) {
  const [history, setHistory] = useState(false);
  const one = priceFor(sub.monthlyBill, 1, info.feePercent);
  const tag =
    sub.status === "overdue" ? { t: `Ran out ${-sub.daysLeft} day${sub.daysLeft === -1 ? "" : "s"} ago`, c: "bg-red-100 text-red-800" }
    : sub.status === "due" ? { t: sub.daysLeft === 0 ? "Due today" : `Due in ${sub.daysLeft} day${sub.daysLeft === 1 ? "" : "s"}`, c: "bg-amber-100 text-amber-900" }
    : { t: "Paid", c: "bg-emerald-100 text-emerald-800" };
  return (
    <div className="rounded-2xl border border-line bg-surface p-5" data-testid="isp-sub">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-tint"><Satellite size={22} /></span>
          <div>
            <p className="font-bold">{sub.label || sub.provider}</p>
            <p className="text-sm text-muted">{sub.accountNumber}{sub.accountEmail ? ` · ${sub.accountEmail}` : ""}</p>
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${tag.c}`} data-testid="isp-status">{tag.t}</span>
      </div>
      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">Next bill</p><p className="font-bold">{nice(sub.paidUntil)}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">Monthly</p><p className="font-bold">{ghs(sub.monthlyBill)} <span className="font-normal text-muted">+ {ghs(one.fee)} fee</span></p></div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Renew automatically</p>
          <label className="mt-0.5 flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={sub.autoRenew} onChange={(e) => onAuto(e.target.checked)} className="h-4 w-4" data-testid="isp-sub-auto" />
            {sub.autoRenew ? (sub.method?.reusable ? sub.method.label : "On: pay once to save your card or wallet") : "Off"}
          </label>
        </div>
      </div>
      {sub.autoRenew && sub.lastResult && !/Renewed/.test(sub.lastResult) && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Last automatic renewal: {sub.lastResult}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onPay} disabled={!info.on || !info.payOnline} className="h-10 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60" data-testid="isp-pay">Pay now</button>
        <button type="button" onClick={onEdit} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line px-4 text-sm font-semibold"><Pencil size={14} /> Edit</button>
        {sub.payments.length > 0 && <button type="button" onClick={() => setHistory((v) => !v)} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold">Payments ({sub.payments.length})</button>}
        <button type="button" onClick={onRemove} aria-label="Remove" className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-soft"><Trash2 size={14} /> Remove</button>
      </div>
      {!info.payOnline && <p className="mt-2 text-xs text-muted">Online payment is not set up yet.</p>}
      {history && (
        <table className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-xs text-muted"><th className="py-1">Date</th><th>Months</th><th>Paid</th><th>{sub.provider}</th></tr></thead>
          <tbody>
            {sub.payments.map((p) => (
              <tr key={p.reference} className="border-t border-line">
                <td className="py-1.5">{dayText(p.at)}</td><td>{p.months}</td><td>{ghs(p.total)}</td>
                <td>{p.forwarded ? <span className="font-semibold text-emerald-700">Paid</span> : <span className="text-muted">Paying…</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** The whole page: the list, Add, and paying. business = the signed-in business's own; else links kept here. */
export function IspSubscriptions({ business = false, returnPath }: { business?: boolean; returnPath: string }) {
  usePlatformCurrency(); // re-render once the platform currency is known
  const [info, setInfo] = useState<IspInfo | null>(null);
  const [subs, setSubs] = useState<IspSub[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<IspSub | null>(null);
  const [paying, setPaying] = useState<IspSub | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const i = await call<IspInfo>("GET", "/api/isp");
    if (i.ok) setInfo(i.json);
    if (business) {
      const m = await call<{ subs: IspSub[] }>("GET", "/api/isp/mine");
      setSubs(m.ok ? m.json.subs : []);
      return;
    }
    const q = new URLSearchParams(window.location.search);
    const id = q.get("id");
    const k = q.get("k");
    if (id && k) keepLink(id, k);
    const list: IspSub[] = [];
    for (const l of savedLinks()) {
      const r = await call<{ sub: IspSub }>("GET", `/api/isp/subscription?id=${l.id}&k=${l.k}`);
      if (r.ok && r.json.sub) list.push(r.json.sub);
      else if (r.json.message) dropLink(l.id);
    }
    setSubs(list);
  }, [business]);

  useEffect(() => {
    void (async () => {
      // Back from Paystack's card page: ?id=…&reference=…
      const q = new URLSearchParams(window.location.search);
      const ref = q.get("reference");
      const id = q.get("id");
      if (ref && id) {
        const r = await call<MomoState>("GET", `/api/isp/pay?id=${id}&k=${q.get("k") ?? ""}&reference=${encodeURIComponent(ref)}`);
        setNotice(r.ok && r.json.status === "paid" ? r.json.message : r.json.message || "We could not confirm that payment yet.");
        q.delete("reference");
        q.delete("trxref");
        window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
      }
      await load();
    })();
  }, [load]);

  async function setAuto(s: IspSub, on: boolean) {
    const { ok, json } = await call<{ sub: IspSub }>("PUT", "/api/isp/subscription", { id: s.id, k: s.key, autoRenew: on });
    if (ok) setSubs((list) => list?.map((x) => (x.id === s.id ? json.sub : x)) ?? null);
  }
  async function remove(s: IspSub) {
    if (!(await askConfirm(`Remove ${s.label || s.provider} (${s.accountNumber}) from here? Its payments stay on record.`, "Remove"))) return;
    const { ok } = await call("DELETE", `/api/isp/subscription?id=${s.id}&k=${s.key}`);
    if (ok) {
      dropLink(s.id);
      setSubs((list) => list?.filter((x) => x.id !== s.id) ?? null);
    }
  }

  if (!info || !subs) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-faint" /></div>;
  if (!info.on) return <div className="rounded-2xl border border-line bg-surface p-8 text-center text-muted" data-testid="isp-closed">Paying your internet bill through HotspotPro is not open yet.</div>;
  const back = (s: IspSub) => `${returnPath}?id=${s.id}${business ? "" : `&k=${s.key}`}`;

  return (
    <div className="space-y-4" data-testid="isp-page">
      {notice && <p className="rounded-xl bg-tint px-4 py-3 text-sm font-semibold">{notice}</p>}
      {subs.map((s) =>
        editing?.id === s.id ? (
          <div key={s.id} className="rounded-2xl border border-line bg-surface p-5">
            <SubForm info={info} sub={s} onCancel={() => setEditing(null)} onSaved={(n) => { setSubs((l) => l?.map((x) => (x.id === n.id ? n : x)) ?? null); setEditing(null); }} />
          </div>
        ) : (
          <SubCard key={s.id} sub={s} info={info} onPay={() => setPaying(s)} onEdit={() => setEditing(s)} onRemove={() => void remove(s)} onAuto={(on) => void setAuto(s, on)} />
        ),
      )}
      {adding ? (
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-4 text-lg font-black">Add your {info.providers[0]?.name ?? "Starlink"}</h2>
          <SubForm
            info={info}
            onCancel={() => setAdding(false)}
            onSaved={(n) => {
              if (!business) {
                keepLink(n.id, n.key);
                window.history.replaceState(null, "", `${returnPath}?id=${n.id}&k=${n.key}`);
              }
              setSubs((l) => [n, ...(l ?? [])]);
              setAdding(false);
            }}
          />
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="isp-add">
          <Plus size={16} /> {subs.length ? "Add another" : `Add my ${info.providers[0]?.name ?? "Starlink"}`}
        </button>
      )}
      {!business && subs.length > 0 && <p className="text-xs text-muted">Your subscriptions are kept on this device. The link in our reminder texts opens them on any phone.</p>}
      {paying && <PayDialog sub={paying} info={info} returnTo={back(paying)} onClose={() => setPaying(null)} onPaid={() => void load()} />}
    </div>
  );
}
