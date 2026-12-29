"use client";

// Settings → Payments of a business that was handed over: before the owner can say where the money goes,
// they type a code sent to the phone on their account.

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type State = { locked: boolean; phone: string; waiting: boolean; sent: boolean };

export function MoneyCode() {
  const [state, setState] = useState<State | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(method: "GET" | "POST" | "PUT", body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/business/money-code", { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) setError(data.message ?? "That did not work.");
      else if (!data.locked) return window.location.reload();
      else setState(data);
    } catch {
      setError("Could not reach the server.");
    }
    setBusy(false);
  }
  useEffect(() => {
    const first = setTimeout(() => void call("GET"), 0);
    return () => clearTimeout(first);
  }, []);

  function confirm(e: FormEvent) {
    e.preventDefault();
    void call("PUT", { code });
  }
  const phone = state?.phone ? `the phone number on your account, ending in ${state.phone}` : "you";

  return (
    <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="money-code">
      <p className="text-lg font-bold text-ink">Confirm it is you</p>
      <p className="mt-2 text-sm text-muted">
        {!state?.waiting
          ? `Before you set where your money goes, we send a code to ${phone}. You do this once.`
          : state.sent
            ? `The code was sent to ${phone}. Give it to nobody, not even the person who set up your business.`
            : `HotspotPro will send the code to ${phone}. Type it here when it comes. It works for 24 hours.`}
      </p>
      {state?.waiting && (
        <form onSubmit={confirm} className="mt-5 flex justify-center gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-label="Code" inputMode="numeric" autoComplete="one-time-code" placeholder="6 digits" className="h-11 w-36 rounded-xl border border-line bg-surface px-3 text-center text-base tabular-nums tracking-widest outline-none focus:border-focus" data-testid="money-code-input" />
          <button type="submit" disabled={busy || code.length !== 6} className="rounded-xl bg-primary px-5 text-sm font-bold text-on-primary disabled:opacity-50" data-testid="money-code-confirm">Confirm</button>
        </form>
      )}
      {error && <p role="alert" className="mt-4 text-sm font-semibold text-[#b91c1c]">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" disabled={busy || !state} onClick={() => void call("POST")} className={`rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50 ${state?.waiting ? "border border-line text-ink-2" : "bg-primary text-on-primary"}`} data-testid="money-code-send">{state?.waiting ? "Send it again" : "Send the code"}</button>
        <Link href="/dashboards/support" className="rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2">Not your number? Contact HotspotPro</Link>
      </div>
    </section>
  );
}
