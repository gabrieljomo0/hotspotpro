"use client";

// While an online payment waits: the bank account to pay into, or the code to type. Used when buying and when topping up.

import { useState } from "react";

import { formatMoney } from "@/app/portal/utils";
import type { TransferDetails } from "./payCountry";

/** Nigeria on Paystack: the one-time account to pay into. */
export function TransferBox({ transfer }: { transfer: TransferDetails }) {
  const [copied, setCopied] = useState(false);
  const until = transfer.expiresAt ? new Date(transfer.expiresAt) : null;
  const row = (label: string, value: string) => (
    <div className="mt-2 flex justify-between gap-3 text-sm first:mt-0">
      <span className="text-muted">{label}</span>
      <span className="text-right font-black text-link">{value}</span>
    </div>
  );
  return (
    <div data-testid="portal-transfer" className="mt-5 rounded-xl border border-line bg-tint p-4 text-left">
      {row("Bank", transfer.bank)}
      <div className="mt-2 flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">Account number</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(transfer.accountNumber).catch(() => {});
            setCopied(true);
          }}
          className="font-mono text-base font-black tracking-wider text-link underline decoration-dotted"
        >
          {transfer.accountNumber} {copied ? "✓" : ""}
        </button>
      </div>
      {transfer.accountName && row("Account name", transfer.accountName)}
      {transfer.amount > 0 && row("Amount", formatMoney(transfer.amount))}
      {transfer.narration && row("Narration", transfer.narration)}
      {until && !Number.isNaN(until.getTime()) && row("Pay before", until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}
    </div>
  );
}

/** Telecel on Paystack: type the code that came to your phone, then approve the prompt. */
export function OtpBox({ onOtp }: { onOtp: (otp: string) => Promise<string> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="mt-5 rounded-xl border border-line bg-tint p-4 text-left"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(await onOtp(code.trim()));
        setBusy(false);
      }}
    >
      <p className="text-sm font-bold text-link">Enter the code sent to your phone</p>
      <p className="mt-1 text-xs text-muted">Telecel Cash sends a code by text. Type it here, then approve the prompt.</p>
      <div className="mt-3 flex gap-2">
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-base font-bold tracking-widest outline-none focus:border-focus"
          aria-label="Code from your phone"
          data-testid="portal-otp"
        />
        <button type="submit" disabled={busy || code.length < 4} className="rounded-lg bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-60">
          {busy ? "…" : "Send"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
