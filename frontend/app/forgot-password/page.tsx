"use client";

// "Forgot password": owners, agents and system users type the email or phone they sign in with and get a one-hour
// link (by email or SMS) to choose a new password. From an agent's own sign-in link their email is filled in.

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { KeyRound, Loader2 } from "lucide-react";

import { bestContact, useSupport } from "@/lib/useSupport";

export default function ForgotPasswordPage() {
  const [login, setLogin] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [agent, setAgent] = useState<{ id: string; email: string } | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("agent");
    if (!id) return;
    fetch(`/api/auth/agent-link/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.found) return;
        setAgent({ id, email: data.email ?? "" });
        setLogin(data.email ?? "");
      })
      .catch(() => undefined);
  }, []);
  const contact = bestContact(useSupport());
  const back = agent ? `/login?agent=${encodeURIComponent(agent.id)}` : "/login";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: login.trim(), agentId: agent && login.trim() === agent.email ? agent.id : undefined }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) setError(data.message ?? "Could not send the link. Try again.");
      else setDone(data.message ?? "If that account exists, we have sent a link to choose a new password.");
    } catch {
      setError("Could not reach the server. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-soft px-4 py-10 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-on-primary">
          <KeyRound size={20} />
        </div>
        <p className="text-xl font-black">Forgot your password?</p>
        {done ? (
          <>
            <p data-testid="forgot-done" className="mt-3 text-sm text-ink-2">{done}</p>
            <p className="mt-2 text-xs text-faint">Nothing arrived after a few minutes? Check your spam folder. Agents and staff can ask their admin. Business owners: if we could not send it, support sees your request and sends you the link{contact ? <>, or <a href={contact} className="font-semibold underline">contact support</a></> : ""}.</p>
            <Link href={back} className="mt-6 inline-block text-sm font-semibold hover:underline">Back to sign in</Link>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              Type the email or phone number you sign in with. We will send you a link to choose a new password.
            </p>
            <form onSubmit={submit} className="mt-6 space-y-4" data-testid="forgot-form">
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">Email or phone</span>
                <input
                  required
                  autoFocus
                  autoComplete="username"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
              {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
              <button type="submit" disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-60">
                {busy && <Loader2 size={16} className="animate-spin" />} Send the link
              </button>
            </form>
            <p className="mt-5 text-center text-sm text-muted">
              Remembered it? <Link href={back} className="font-semibold text-ink hover:underline">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
