"use client";

// The owner of a business that was handed over still uses the default password their installer knows:
// a button in the strip on top, and a window to choose their own. Once they do, the installer is out.

import { useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/shared/PasswordInput";
import { useMe } from "@/components/dashboard/shared/useMe";

const input = "mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";

export function OwnPasswordButton({ className }: { className: string }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} data-testid="own-password-open">Choose my own password</button>
      {open && <OwnPasswordForm start={me?.defaultLogin ?? { email: "", phone: "" }} onClose={() => setOpen(false)} />}
    </>
  );
}

function OwnPasswordForm({ start, onClose }: { start: { email: string; phone: string }; onClose: () => void }) {
  const [email, setEmail] = useState(start.email);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (password !== again) return setError("The two passwords are not the same.");
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newPassword: password, email }) });
      const body = await r.json().catch(() => ({}));
      if (r.ok) return window.location.reload();
      setError(body.message ?? "Could not save it.");
    } catch {
      setError("Could not reach the server.");
    }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-[104] overflow-y-auto bg-slate-950/60 text-left font-normal">
      <div className="flex min-h-full items-center justify-center p-4">
        <form onSubmit={save} role="dialog" aria-label="Choose your own password" className="w-full max-w-md rounded-2xl bg-surface p-6 text-sm text-ink" data-testid="own-password-form">
          <p className="text-xl font-black">Choose your own password</p>
          <p className="mt-1 text-muted">The person who set up your business knows the one you use now. After this they can no longer sign in.</p>
          <label className="mt-5 block font-semibold text-ink-2">Your own email{start.phone ? " (you can leave it empty)" : ""}
            <input type="email" autoComplete="email" required={!start.phone} value={email} onChange={(e) => setEmail(e.target.value)} className={input} data-testid="own-email" />
            <span className="mt-1 block text-xs font-normal text-faint">Change it if it is not yours: a new password can be sent there.</span>
          </label>
          <label className="mt-4 block font-semibold text-ink-2">New password
            <PasswordInput autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
          </label>
          <label className="mt-4 block font-semibold text-ink-2">Type it again
            <PasswordInput autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} className={input} />
          </label>
          {error && <p role="alert" className="mt-4 font-semibold text-[#b91c1c]">{error}</p>}
          <div className="mt-5 flex gap-2">
            <button type="submit" disabled={busy} className="h-11 flex-1 rounded-xl bg-primary font-bold text-on-primary disabled:opacity-60" data-testid="own-password-save">{busy ? "Saving…" : "Save"}</button>
            <button type="button" onClick={onClose} className="h-11 rounded-xl border border-line px-5 font-bold text-ink-2">Not now</button>
          </div>
        </form>
      </div>
    </div>
  );
}
