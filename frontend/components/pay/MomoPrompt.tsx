"use client";

// Paying with Mobile Money without leaving the page: type the number, the network asks for the PIN on that phone, and this
// box says when it is paid. Used by the shop's cart and the courses. Telecel may send a code first.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Smartphone } from "lucide-react";

export type Prompt = { status: "prompt" | "otp" | "paid" | "failed"; message: string; whatsapp?: string };
const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
const main = "h-12 w-full rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60";
const TOO_LATE = "We did not get your approval in time. If no message came up, dial *170# on MTN and look under My Approvals, or try again.";

/** The network a Ghana number is on, or "" when it cannot pay this way. The server decides. */
export function momoNetwork(phone: string) {
  let p = phone.replace(/[^0-9]/g, "");
  if (p.startsWith("233")) p = `0${p.slice(3)}`;
  if (p.length !== 10) return "";
  const start = p.slice(0, 3);
  if (["024", "025", "053", "054", "055", "059"].includes(start)) return "MTN MoMo";
  if (["020", "050"].includes(start)) return "Telecel Cash";
  if (["026", "027", "056", "057"].includes(start)) return "AirtelTigo Money";
  return "";
}

export function MomoPrompt({ url, look, body, amount, phone: first = "", start, onPaid, children }: {
  /** Where to POST the number or the code, and the address (GET) that tells how far the payment is. */
  url: string; look: string; body: (v: { phone: string } | { otp: string }) => Record<string, unknown>;
  /** The amount in words, like GH₵ 50. */
  amount: string; phone?: string;
  /** A prompt that was already sent. */
  start?: Prompt;
  onPaid: (p: Prompt) => void;
  /** Other ways to pay, shown when nothing is waiting on the phone. */
  children?: React.ReactNode;
}) {
  const [phone, setPhone] = useState(momoNetwork(first) ? first : "");
  const [state, setState] = useState<Prompt | null>(start ?? null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const paid = useRef(onPaid);
  useEffect(() => { paid.current = onPaid; });

  const waiting = state?.status === "prompt";
  // Waiting for the PIN: ask every 4 seconds, for up to 3 minutes.
  useEffect(() => {
    if (!waiting) return;
    let tries = 0, stop = false;
    const timer = window.setInterval(async () => {
      tries += 1;
      const r = await fetch(look, { cache: "no-store" }).catch(() => null);
      const d = r?.ok ? ((await r.json().catch(() => null)) as Prompt | null) : null;
      if (stop) return;
      if (d?.status && d.status !== "prompt") setState(d);
      else if (tries >= 45) setState({ status: "failed", message: TOO_LATE });
    }, 4000);
    return () => { stop = true; window.clearInterval(timer); };
  }, [waiting, look]);
  useEffect(() => { if (state?.status === "paid") paid.current(state); }, [state]);

  async function post(v: { phone: string } | { otp: string }) {
    setBusy(true); setError("");
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body(v)) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as Partial<Prompt> | undefined;
    setBusy(false);
    if (r?.ok && d?.status) { setOtp(""); setState(d as Prompt); } else setError(d?.message || "Could not reach the server. Check your connection and try again.");
  }
  function send(e: FormEvent) {
    e.preventDefault();
    if (!momoNetwork(phone)) { setError("Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567."); return; }
    void post({ phone });
  }

  if (state?.status === "paid") return <p className="flex items-center justify-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Payment received…</p>;
  if (waiting) return (
    <div className="space-y-4 text-center" data-testid="prompt-waiting">
      <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-tint">
        <Smartphone size={28} />
        <Loader2 size={64} className="absolute inset-0 animate-spin opacity-30" />
      </div>
      <h2 className="text-xl font-black">Check your phone</h2>
      <p className="text-sm text-ink-2">Enter your Mobile Money PIN{phone ? <> on <strong>{phone}</strong></> : " on your phone"} to pay <strong>{amount}</strong>.</p>
      <p className="text-xs text-muted">This page moves on by itself when you approve. We never ask you for your PIN.</p>
      <button type="button" onClick={() => setState(null)} className="text-sm font-semibold text-muted underline" data-testid="prompt-again">No message on the phone? Try again or use another number</button>
    </div>
  );
  if (state?.status === "otp") return (
    <form onSubmit={(e) => { e.preventDefault(); void post({ otp }); }} className="space-y-3" data-testid="prompt-otp">
      <p className="text-sm text-ink-2">{state.message}</p>
      <input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder="Code" aria-label="Code from your network" className={field} data-testid="prompt-code" />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy || !otp.trim()} className={main} data-testid="prompt-code-send">{busy ? "Checking…" : `Pay ${amount}`}</button>
      <button type="button" onClick={() => { setState(null); setError(""); }} className="text-sm font-semibold text-muted underline">Use another number</button>
    </form>
  );
  const net = momoNetwork(phone);
  return (
    <div className="space-y-3">
      <form onSubmit={send} className="space-y-3" data-testid="prompt-form">
        {state?.status === "failed" && !error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" data-testid="prompt-failed">{state.message}</p>}
        <label className="block text-left">
          <span className="mb-1 block text-sm font-semibold text-ink-2">Mobile Money number</span>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="0241234567" className={field} data-testid="prompt-phone" />
          <span className="mt-1 block text-xs text-muted">{net ? `${net}. The PIN message comes to this phone.` : "MTN, Telecel or AirtelTigo"}</span>
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-left text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className={main} data-testid="prompt-send">{busy ? "Sending…" : `Pay ${amount}`}</button>
      </form>
      {children}
    </div>
  );
}
