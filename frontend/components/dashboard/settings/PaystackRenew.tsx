"use client";

// Paying the HotspotPro subscription. Mobile money goes straight to the phone: the owner types their
// number, the network's PIN prompt pops up on the phone, they enter their MoMo PIN and the months are
// added here. Card (or anything else) still opens Paystack's own page.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Smartphone, X } from "lucide-react";

import { accessChanged, formatAccessDate, useAccess } from "@/components/dashboard/shared/useAccess";
import { billingChanged, billingMoney, type BillingInfo } from "@/components/dashboard/shared/useBilling";

const PERIOD_OPTIONS = [
  { months: 1, label: "1 Month" },
  { months: 3, label: "3 Months" },
  { months: 6, label: "6 Months" },
  { months: 12, label: "12 Months" },
];

type MomoState = { reference: string; status: "prompt" | "otp" | "paid" | "failed"; message: string; months?: number };

const input = "h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-emerald-500";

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

export function PaystackRenew({ billing, onClose }: { billing: BillingInfo; onClose: () => void }) {
  const access = useAccess();
  const [months, setMonths] = useState(1);
  const [autoRenew, setAutoRenew] = useState(true);
  const [phone, setPhone] = useState(billing.momoPhone ?? "");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState<"" | "momo" | "card" | "otp">("");
  const [error, setError] = useState("");
  const [momo, setMomo] = useState<MomoState | null>(null);
  const tries = useRef(0);

  const total = months * billing.monthlyFee;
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
    }
  }, [momo?.status]);

  async function sendPrompt(event: FormEvent) {
    event.preventDefault();
    if (!net) {
      setError("Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567.");
      return;
    }
    setBusy("momo");
    setError("");
    const { ok, json } = await call("POST", "/api/billing/momo", { months, autoRenew, phone });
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
    const { ok, json } = await call("POST", "/api/billing/pay", { months, autoRenew });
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
        <p className="text-base font-bold text-[#1a1a1a]">Payment received</p>
        <p className="text-sm text-[#737373]">
          {momo.months ? `${momo.months} month${momo.months === 1 ? "" : "s"} added.` : momo.message}
          {access ? ` Your subscription now runs until ${formatAccessDate(access.untilMs)}.` : ""}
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
        <p className="text-base font-bold text-[#1a1a1a]">Check your phone</p>
        <p className="text-sm text-[#525252]">
          A prompt for <b>{billingMoney(total, billing.currency)}</b> has been sent to <b>{phone}</b>. Enter your MoMo PIN on the phone to approve.
        </p>
        <p className="text-xs text-[#a3a3a3]">This page updates by itself as soon as you approve.</p>
        <button type="button" onClick={startOver} className="text-sm font-semibold text-[#737373] underline">
          Use another number
        </button>
      </div>
    );
  } else if (momo?.status === "otp") {
    body = (
      <form onSubmit={sendCode} data-testid="momo-otp" className="space-y-4">
        <p className="text-sm text-[#525252]">{momo.message}</p>
        <input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoFocus placeholder="Code" className={input} />
        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy === "otp" || !otp.trim()} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-60">
            {busy === "otp" ? "Checking…" : "Confirm payment"}
          </button>
          <button type="button" onClick={startOver} className="rounded-xl border border-[#e6e6e6] px-5 py-2.5 text-sm font-bold text-[#525252]">
            Back
          </button>
        </div>
      </form>
    );
  } else {
    body = (
      <form onSubmit={sendPrompt} className="space-y-4">
        {momo?.status === "failed" && <p data-testid="momo-failed" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{momo.message}</p>}
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Subscription Period</span>
          <select value={months} onChange={(event) => setMonths(Number(event.target.value))} className={input}>
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.months} value={opt.months}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <div className="rounded-xl border-2 border-emerald-200 bg-white px-4 py-3 text-sm">
          <span className="font-semibold text-[#525252]">
            {months} month{months === 1 ? "" : "s"} × {billingMoney(billing.monthlyFee, billing.currency)}
          </span>
          <p data-testid="paystack-total" className="mt-0.5 text-base font-black text-[#1a1a1a]">Total: {billingMoney(total, billing.currency)}</p>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#525252]">Mobile Money number</span>
          <input data-testid="momo-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0241234567" className={input} />
          <span className="mt-1 block text-xs text-[#a3a3a3]">{net ? `${net} — the PIN prompt comes to this phone.` : "MTN, Telecel or AirtelTigo."}</span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#e6e6e6] px-4 py-3 text-sm">
          <input type="checkbox" data-testid="paystack-auto-renew" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>
            <span className="block font-semibold text-[#1a1a1a]">Renew automatically</span>
            <span className="text-xs text-[#737373]">
              Every {months} month{months === 1 ? "" : "s"}, 2 days before your subscription ends, we send the payment again. You can switch this off any time.
            </span>
          </span>
        </label>
        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
        <div className="flex flex-wrap gap-2 pt-2">
          <button type="submit" data-testid="momo-pay" disabled={!!busy} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-60">
            {busy === "momo" ? "Sending prompt…" : `Pay ${billingMoney(total, billing.currency)}`}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e6e6e6] bg-white px-5 py-2.5 text-sm font-bold text-[#525252] hover:bg-[#f7f7f7]">
            Cancel
          </button>
        </div>
        <button type="button" onClick={payByCard} disabled={!!busy} className="text-xs font-semibold text-[#737373] underline disabled:opacity-60">
          {busy === "card" ? "Opening Paystack…" : "Pay with a card instead"}
        </button>
      </form>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div data-testid="paystack-renew" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-1 flex items-start justify-between">
          <h3 className="text-lg font-bold text-[#1a1a1a]">Renew Subscription</h3>
          <button type="button" onClick={onClose} className="text-[#a3a3a3] hover:text-[#525252]">
            <X size={18} />
          </button>
        </div>
        {!momo && (
          <p className="mb-5 text-sm text-[#737373]">
            {access?.locked ? "Your subscription has run out. Paying switches your Wi-Fi back on from today." : `Your subscription is paid until ${access ? formatAccessDate(access.untilMs) : "…"}. Additional months will be added.`}
          </p>
        )}
        <div className={momo ? "pt-4" : ""}>{body}</div>
      </div>
    </div>
  );
}
