"use client";

// Paying the HotspotPro subscription. Mobile money goes straight to the phone: the owner types their
// number, the network's PIN prompt pops up on the phone, they enter their MoMo PIN and the months are
// added here. Card (or anything else) still opens Paystack's own page.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Smartphone, X } from "lucide-react";

import { accessChanged, formatAccessDate, useAccess } from "@/components/dashboard/shared/useAccess";
import { billingChanged, billingMoney, billAmount, flatBillFor, type BillingInfo, type ExtraKey, type PayPlan } from "@/components/dashboard/shared/useBilling";
import { useCountry } from "@/components/dashboard/shared/useCountry";
import { BillLines } from "./BillLines";

const PERIOD_OPTIONS = [
  { months: 1, label: "1 Month" },
  { months: 3, label: "3 Months" },
  { months: 6, label: "6 Months" },
  { months: 12, label: "12 Months" },
];

type MomoState = { reference: string; status: "prompt" | "otp" | "paid" | "failed"; message: string; months?: number };

const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-emerald-500";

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

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(url, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  const json = (await r?.json().catch(() => ({}))) as Partial<MomoState> & { message?: string; url?: string };
  return { ok: !!r?.ok, json: json ?? {} };
}

/** Paying for an add-on (Site blocking, or a one-time extra) instead of the bill: its own price, no automatic renewal. */
export type PaystackAddon = { product: "siteblock" | "sms" | ExtraKey; /** Which SMS bundle. */ bundle?: string; title: string; once?: boolean; monthlyFee: number; intro: string; onPaid: () => void };

export function PaystackRenew({ billing, onClose, addon, plan = billing.plan, routerIds }: { billing: BillingInfo; onClose: () => void; addon?: PaystackAddon; plan?: PayPlan; /** Flat fee: the routers ticked to start with. */ routerIds?: string[] }) {
  const access = useAccess();
  // The PIN prompt only reaches Ghana's networks. Owners elsewhere pay by card, unless they have a Ghana number.
  const country = useCountry();
  const [ghanaNumber, setGhanaNumber] = useState(false);
  const byCard = !!country && country !== "Ghana" && !ghanaNumber;
  const [months, setMonths] = useState(1);
  const [autoRenew, setAutoRenew] = useState(true);
  const [phone, setPhone] = useState(billing.momoPhone ?? "");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState<"" | "momo" | "card" | "otp">("");
  const [error, setError] = useState("");
  const [momo, setMomo] = useState<MomoState | null>(null);
  const tries = useRef(0);
  // Called once when an add-on payment goes through (a ref, so a new callback each render does not re-run it).
  const onPaid = useRef(addon?.onPaid);
  useEffect(() => {
    onPaid.current = addon?.onPaid;
  });

  // The bill for this plan; a share of sales is what is owed so far, a flat fee is paid for months ahead.
  // On the flat fee the owner ticks the routers to pay for: to start, the ones that are due, else all of them.
  const routers = !addon && plan === "flat" ? access?.routers ?? [] : [];
  const [ticked, setTicked] = useState<string[] | null>(routerIds ?? null);
  const [openedAt] = useState(() => Date.now());
  const due = routers.filter((r) => r.untilMs - openedAt <= 7 * 86400000);
  const chosen = ticked ?? (due.length ? due : routers).map((r) => r.id);
  const bill = addon ? null : plan === "flat" ? (billing.flat ? (routers.length ? flatBillFor(billing.flat, chosen.length) : billing.flat.bill) : null) : billing.share?.bill ?? null;
  const byMonth = addon ? !addon.once : plan === "flat";
  const fee = addon?.monthlyFee ?? 0;
  const total = bill ? billAmount(bill, byMonth ? months : 0) : byMonth ? months * fee : fee;
  const extra = addon ? { product: addon.product, bundle: addon.bundle } : { plan, ...(routers.length ? { routers: chosen } : {}) };
  const noneTicked = routers.length > 0 && chosen.length === 0;
  const net = network(phone);

  // Waiting for the PIN: ask every 4 seconds, for up to 3 minutes.
  const reference = momo?.status === "prompt" ? momo.reference : "";
  useEffect(() => {
    if (!reference) return;
    tries.current = 0;
    const timer = window.setInterval(async () => {
      tries.current += 1;
      const { ok, json } = await call("GET", `/api/billing/momo?reference=${encodeURIComponent(reference)}`);
      if (ok && json.status && json.status !== "prompt") {
        setMomo(json as MomoState);
      } else if (tries.current >= 45) {
        setMomo({ reference, status: "failed", message: "We did not get your approval in time. If no prompt came up, dial *170# (MTN) and check Approvals, or try again." });
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [reference]);

  useEffect(() => {
    if (momo?.status === "paid") {
      accessChanged();
      billingChanged();
      onPaid.current?.();
    }
  }, [momo?.status]);

  async function sendPrompt(event: FormEvent) {
    event.preventDefault();
    if (byCard) return payByCard();
    if (!net) {
      setError("Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567.");
      return;
    }
    setBusy("momo");
    setError("");
    const { ok, json } = await call("POST", "/api/billing/momo", { months, autoRenew: !addon && autoRenew, phone, ...extra });
    setBusy("");
    if (ok && json.status) setMomo(json as MomoState);
    else setError(json.message || "Could not send the payment prompt. Try again.");
  }

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    if (!momo) return;
    setBusy("otp");
    setError("");
    const { ok, json } = await call("PUT", "/api/billing/momo", { reference: momo.reference, otp });
    setBusy("");
    if (ok && json.status) setMomo(json as MomoState);
    else setError(json.message || "That code was not accepted.");
  }

  async function payByCard() {
    setBusy("card");
    setError("");
    const { ok, json } = await call("POST", "/api/billing/pay", { months, autoRenew: !addon && autoRenew, ...extra });
    if (ok && json.url) {
      window.location.href = json.url;
      return;
    }
    setBusy("");
    setError(json.message || "Could not open Paystack. Try again.");
  }

  function startOver() {
    setMomo(null);
    setOtp("");
    setError("");
  }

  let body;
  if (momo?.status === "paid") {
    body = (
      <div data-testid="momo-paid" className="space-y-4 text-center">
        <CheckCircle2 size={48} className="mx-auto text-emerald-500" />
        <p className="text-base font-bold text-ink">Payment received</p>
        <p className="text-sm text-muted">
          {momo.months ? `${momo.months} month${momo.months === 1 ? "" : "s"} added.` : momo.message}
          {access && !addon && access.mode !== "free" && !routers.length ? ` ${plan === "flat" ? "Paid until" : "Your next bill is on"} ${formatAccessDate(access.untilMs)}.` : ""}
        </p>
        <button type="button" onClick={onClose} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600">
          Done
        </button>
      </div>
    );
  } else if (momo?.status === "prompt") {
    body = (
      <div data-testid="momo-waiting" className="space-y-4 text-center">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50">
          <Smartphone size={30} className="text-emerald-600" />
          <Loader2 size={64} className="absolute inset-0 animate-spin text-emerald-300" />
        </div>
        <p className="text-base font-bold text-ink">Check your phone</p>
        <p className="text-sm text-ink-2">
          A prompt for <b>{billingMoney(total, billing.currency)}</b> has been sent to <b>{phone}</b>. Enter your MoMo PIN on the phone to approve.
        </p>
        <p className="text-xs text-faint">This page updates by itself as soon as you approve.</p>
        <button type="button" onClick={startOver} className="text-sm font-semibold text-muted underline">
          Use another number
        </button>
      </div>
    );
  } else if (momo?.status === "otp") {
    body = (
      <form onSubmit={sendCode} data-testid="momo-otp" className="space-y-4">
        <p className="text-sm text-ink-2">{momo.message}</p>
        <input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoFocus placeholder="Code" className={input} />
        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy === "otp" || !otp.trim()} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-60">
            {busy === "otp" ? "Checking…" : "Confirm payment"}
          </button>
          <button type="button" onClick={startOver} className="rounded-xl border border-line px-5 py-2.5 text-sm font-bold text-ink-2">
            Back
          </button>
        </div>
      </form>
    );
  } else {
    body = (
      <form onSubmit={sendPrompt} className="space-y-4">
        {momo?.status === "failed" && <p data-testid="momo-failed" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{momo.message}</p>}
        {byMonth && <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink-2">Pay for</span>
          <select value={months} onChange={(event) => setMonths(Number(event.target.value))} className={input}>
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.months} value={opt.months}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>}
        {routers.length > 0 && (
          <fieldset data-testid="pay-routers" className="rounded-xl border border-line px-4 py-2">
            <legend className="px-1 text-sm font-semibold text-ink-2">Routers to pay for</legend>
            <div className="max-h-44 divide-y divide-line-soft overflow-y-auto">
              {routers.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-3 py-2 text-sm">
                  <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => setTicked(chosen.includes(r.id) ? chosen.filter((x) => x !== r.id) : [...chosen, r.id])} className="h-4 w-4" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{r.name}</span>
                  <span className={`text-xs ${r.locked || r.mode === "grace" ? "font-semibold text-red-600" : "text-muted"}`}>
                    {r.locked ? "Switched off" : r.mode === "grace" ? "Due now" : `Until ${formatAccessDate(r.untilMs)}`}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {bill ? <div className="rounded-xl border border-line px-4 py-2" data-testid="paystack-total"><BillLines bill={bill} months={byMonth ? months : 0} currency={billing.currency} /></div> : <div className="rounded-xl border-2 border-emerald-200 bg-surface px-4 py-3 text-sm">
          <span className="font-semibold text-ink-2">
            {byMonth ? `${months} month${months === 1 ? "" : "s"} × ${billingMoney(fee, billing.currency)}` : "One time"}
          </span>
          <p data-testid="paystack-total" className="mt-0.5 text-base font-black text-ink">Total: {billingMoney(total, billing.currency)}</p>
        </div>}
        {!byCard && <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink-2">{country && country !== "Ghana" ? "Ghana Mobile Money number" : "Mobile Money number"}</span>
          <input data-testid="momo-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0241234567" className={input} />
          <span className="mt-1 block text-xs text-faint">{net ? `${net} — the PIN prompt comes to this phone.` : "MTN, Telecel or AirtelTigo."}</span>
        </label>}
        {!addon && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line px-4 py-3 text-sm">
          <input type="checkbox" data-testid="paystack-auto-renew" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>
            <span className="block font-semibold text-ink">Pay automatically</span>
            <span className="text-xs text-muted">
              {byMonth ? `Every ${months} month${months === 1 ? "" : "s"}, 2 days before a paid router runs out, we send its payment again.` : "When each 30 days end, we send the payment for that bill."} You can switch this off any time.
            </span>
          </span>
        </label>
        )}
        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex flex-wrap gap-2 pt-2">
          <button type="submit" data-testid="momo-pay" disabled={!!busy || total <= 0 || noneTicked} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-60">
            {busy === "momo" ? "Sending prompt…" : byCard && busy === "card" ? "Opening Paystack…" : `Pay ${billingMoney(total, billing.currency)}${byCard ? " by card" : ""}`}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-soft-2">
            Cancel
          </button>
        </div>
        <button type="button" onClick={byCard ? () => { setGhanaNumber(true); setError(""); } : payByCard} disabled={!!busy || noneTicked} data-testid="pay-other-way" className="text-xs font-semibold text-muted underline disabled:opacity-60">
          {byCard ? "Pay with a Ghana Mobile Money number instead" : busy === "card" ? "Opening Paystack…" : "Pay with a card instead"}
        </button>
      </form>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div data-testid="paystack-renew" className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-surface p-6 shadow-2xl">
        <div className="mb-1 flex items-start justify-between">
          <h3 className="text-lg font-bold text-ink">{addon ? addon.title : plan === "flat" ? "Pay the flat fee" : "Pay your bill"}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-faint hover:text-ink-2">
            <X size={18} />
          </button>
        </div>
        {!momo && (
          <p className="mb-5 text-sm text-muted">
            {addon ? addon.intro : plan === "flat" ? "Each router has its own date. The months are added to the routers you pay for; one that is switched off starts again from today." : access?.locked ? "Your payment is overdue. Paying switches your Wi-Fi back on from today." : "Your share of the sales so far. A new count starts after you pay."}
          </p>
        )}
        <div className={momo ? "pt-4" : ""}>{body}</div>
      </div>
    </div>
  );
}
