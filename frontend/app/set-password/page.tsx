"use client";

// The link an installer's client gets when their WiFi business is handed over:
// choose a password, and you are signed in to your own dashboard.

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { KeyRound } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";

type Info = { name: string; businessName: string; phone: string };

function SetPassword() {
  const params = useSearchParams();
  const token = params.get("t") ?? "";
  // Came from "Forgot password" rather than a new business being handed over.
  const reset = params.get("reset") === "1";
  const [info, setInfo] = useState<Info | null>(null);
  const [bad, setBad] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/auth/set-password?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (r.ok) setInfo(data);
        else setBad(data.message ?? "This link does not work.");
      })
      .catch(() => setBad("Could not reach the server. Try again in a moment."));
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) return setError("The password must be at least 8 characters.");
    if (password !== again) return setError("The two passwords are not the same.");
    setBusy(true);
    try {
      const r = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(data.message ?? "Could not save the password.");
        return;
      }
      purgeLocalCache();
      window.location.assign(data.redirect ?? "/dashboards");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const input = "h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f4f4] px-4 py-10 text-[#1a1a1a]">
      <div className="w-full max-w-md rounded-2xl border border-[#e6e6e6] bg-white p-8 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a1a1a] text-white">
          <KeyRound size={20} />
        </div>
        {bad ? (
          <>
            <p className="text-lg font-bold">This link does not work</p>
            <p className="mt-2 text-sm text-[#737373]">{bad}</p>
            <Link href="/login" className="mt-4 inline-block text-sm font-semibold hover:underline">Go to sign in</Link>
          </>
        ) : !info ? (
          <p className="text-sm text-[#a3a3a3]">Checking your link…</p>
        ) : (
          <>
            <p className="text-xl font-black">{reset ? "Choose a new password" : `Welcome, ${info.name.split(" ")[0] || "there"}`}</p>
            <p className="mt-1 text-sm text-[#737373]">
              {reset ? (
                <>New password for <strong className="text-[#1a1a1a]">{info.businessName}</strong>. You are signed in as soon as you save it.</>
              ) : (
                <>
                  Your WiFi business <strong className="text-[#1a1a1a]">{info.businessName}</strong> is ready. Choose a password to sign in.
                  {info.phone ? ` Next time, sign in with ${info.phone} and this password.` : ""}
                </>
              )}
            </p>
            <form onSubmit={submit} className="mt-6 space-y-4" data-testid="set-password-form">
              <label className="block">
                <span className="mb-1 block text-sm text-[#525252]">New password</span>
                <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-[#525252]">Type it again</span>
                <input type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} className={input} />
              </label>
              <p className="-mt-2 text-xs text-[#a3a3a3]">At least 8 characters. Only you will know it; nobody else can see it.</p>
              {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
              <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-[#1a1a1a] text-sm font-bold text-white disabled:opacity-60">
                {busy ? "Saving…" : "Save password and sign in"}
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
