"use client";

// The link an installer's client gets when their WiFi business is handed over:
// choose a password, and you are signed in to your own dashboard.

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { KeyRound } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { isCurrencyCode, setCurrencySettings } from "@/components/dashboard/shared/currency";
import { REGIONS } from "@/lib/regions";
import { rememberSignIn } from "@/lib/savedLogin";

type Info = { name: string; businessName: string; phone: string; email?: string; allows?: "password" | "email" | "both"; member?: boolean; signup?: boolean; /** Their installer handed them a business: the first password of the account. */ first?: boolean; country?: string };

function SetPassword() {
  const params = useSearchParams();
  const token = params.get("t") ?? "";
  // Came from "Forgot password" rather than a new business being handed over.
  const reset = params.get("reset") === "1";
  const [info, setInfo] = useState<Info | null>(null);
  const [bad, setBad] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/auth/set-password?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (r.ok) {
          setInfo(data);
          setEmail(data.email ?? "");
        }
        else setBad(data.message ?? "This link does not work.");
      })
      .catch(() => setBad("Could not reach the server. Try again in a moment."));
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const allows = info?.allows ?? "password";
    const needsPassword = allows !== "email";
    if (allows !== "password" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Type a valid email address.");
    if (needsPassword || password) {
      if (password.length < 8) return setError("The password must be at least 8 characters.");
      if (password !== again) return setError("The two passwords are not the same.");
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, ...(info?.allows && info.allows !== "password" ? { email: email.trim() } : info?.first ? { email: email.trim() } : {}) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(data.message ?? "Could not save the password.");
        return;
      }
      if (info?.signup) {
        await rememberSignIn(true, info.email || info.phone, password);
        try { window.localStorage.removeItem("hotspotpro:ref"); } catch { /* storage blocked */ }
      }
      purgeLocalCache();
      // A new account: prices in the money of the country it was opened from.
      const money = info?.signup && REGIONS.find((r) => r.country === info.country)?.currency;
      if (money && isCurrencyCode(money)) setCurrencySettings({ code: money, mode: "manual" });
      window.location.assign(data.redirect ?? "/dashboards");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

  return (
    <main className="flex min-h-screen items-center justify-center bg-soft px-4 py-10 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-on-primary">
          <KeyRound size={20} />
        </div>
        {bad ? (
          <>
            <p className="text-lg font-bold">This link does not work</p>
            <p className="mt-2 text-sm text-muted">{bad}</p>
            <Link href="/login" className="mt-4 inline-block text-sm font-semibold hover:underline">Go to sign in</Link>
          </>
        ) : !info ? (
          <p className="text-sm text-faint">Checking your link…</p>
        ) : (
          <>
            <p className="text-xl font-black">{info.signup ? "Create your password" : info.allows === "both" ? "Update your email and password" : info.allows === "email" ? "Update your sign-in email" : reset && !info.first ? "Choose a new password" : `Welcome, ${info.name.split(" ")[0] || "there"}`}</p>
            <p className="mt-1 text-sm text-muted">
              {info.signup ? (
                <>You will sign in with <strong className="break-words text-ink">{info.email || info.phone}</strong> and this password.</>
              ) : reset && !info.first ? (
                <>New password for <strong className="text-ink">{info.businessName}</strong>. {info.member ? "Then sign in with it." : "You are signed in as soon as you save it."}</>
              ) : (
                <>
                  Your WiFi business <strong className="text-ink">{info.businessName}</strong> is ready. Choose a password to sign in.
                  {info.phone ? <> Your username is your phone number, <strong className="text-ink">{info.phone}</strong>, or the email below.</> : ""}
                </>
              )}
            </p>
            <form onSubmit={submit} className="mt-6 space-y-4" data-testid="set-password-form">
              {/* So the phone saves the new password under the right name. */}
              {info.allows !== "email" && info.allows !== "both" && <input type="text" autoComplete="username" value={info.email || info.phone} readOnly hidden />}
              {info.allows && info.allows !== "password" && (
                <label className="block">
                  <span className="mb-1 block text-sm text-ink-2">Email you sign in with</span>
                  <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} data-testid="set-email" />
                </label>
              )}
              {info.first && info.allows === "password" && (
                <label className="block">
                  <span className="mb-1 block text-sm text-ink-2">Your own email{info.phone ? " (you can leave it empty)" : ""}</span>
                  <input type="email" autoComplete="email" required={!info.phone} value={email} onChange={(e) => setEmail(e.target.value)} className={input} data-testid="set-own-email" />
                  <span className="mt-1 block text-xs text-faint">You can sign in with it and get a new password on it, so it must be yours.</span>
                </label>
              )}
              {info.allows === "email" && <p className="-mt-2 text-xs text-faint">Leave the password boxes empty to keep your current password.</p>}
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">{info.signup ? "Password" : "New password"}</span>
                <PasswordInput autoComplete="new-password" required={info.allows !== "email"} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">Type it again</span>
                <PasswordInput autoComplete="new-password" required={info.allows !== "email"} value={again} onChange={(e) => setAgain(e.target.value)} className={input} />
              </label>
              <p className="-mt-2 text-xs text-faint">At least 8 characters. Only you will know it; nobody else can see it.</p>
              {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
              <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-60">
                {busy ? "Saving…" : info.allows && info.allows !== "password" ? "Save and sign in" : info.signup ? "Create my account" : info.member ? "Save password" : "Save password and sign in"}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense>
      <SetPassword />
    </Suspense>
  );
}
