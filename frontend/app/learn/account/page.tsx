"use client";

// Sign up / sign in for the Learn area. A learning account is separate from a HotspotPro business
// account: it only opens the learning dashboard (/learn/dashboard).

import Link from "next/link";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { RememberPassword } from "@/components/shared/RememberPassword";
import { rememberSignIn, rememberedLogin } from "@/lib/savedLogin";
import { useEffect, useState } from "react";
import { ArrowLeft, GraduationCap } from "lucide-react";

const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";

/** Only paths inside the Learn area may be used as "where to go next". */
function safeNext(raw: string | null) {
  return raw && raw.startsWith("/learn/") && !raw.startsWith("//") ? raw : "/learn/dashboard";
}

export default function LearnAccountPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [next, setNext] = useState("/learn/dashboard");
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [language, setLanguage] = useState("English");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address bar
    if (params.get("mode") === "signup") setMode("signup");
    setNext(safeNext(params.get("next")));
    const saved = rememberedLogin("learn");
    setRemember(saved.on);
    if (params.get("mode") !== "signup") setLogin(saved.login);
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(mode === "signup" ? "/api/learn/register" : "/api/learn/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, login, password, language } : { login, password }),
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) {
        setError(data.message || "Something went wrong. Try again.");
        return;
      }
      await rememberSignIn(remember, login.trim(), password, "learn");
      window.location.assign(next);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-soft px-4 py-10 text-ink">
      <div className="w-full max-w-md">
        <Link href="/learn" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-muted hover:underline">
          <ArrowLeft size={16} /> Back to courses
        </Link>
        <div className="rounded-lg border border-line bg-surface p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-on-primary">
            <GraduationCap size={26} />
          </span>
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-muted">Learn</p>
          <h1 className="mt-1 text-2xl font-black">{mode === "signup" ? "Create your learning account" : "Sign in to learn"}</h1>
          <p className="mt-1 text-sm text-muted">
            {mode === "signup"
              ? "Free to sign up. Enroll in courses and follow the lessons at your own pace."
              : "Open your courses and carry on where you stopped."}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <label className="block">
                <span className="mb-1 block text-sm text-ink-2">Full name</span>
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-sm text-ink-2">Phone number or email</span>
              <input className={field} value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="0241234567 or you@example.com" maxLength={120} required data-testid="learn-login" />
              {mode === "signup" && <span className="mt-1 block text-xs text-muted">You sign in with it next time. Outside Ghana, start with + and your country code.</span>}
            </label>
            {mode === "signup" && (
              <fieldset>
                <legend className="mb-1 block text-sm text-ink-2">I want to learn in</legend>
                <div className="grid grid-cols-2 gap-2">
                  {["English", "Twi"].map((l) => (
                    <label key={l} className={`flex h-12 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${language === l ? "border-primary bg-tint" : "border-line"}`}>
                      <input type="radio" name="language" value={l} checked={language === l} onChange={() => setLanguage(l)} className="sr-only" />
                      {l}
                    </label>
                  ))}
                </div>
                <span className="mt-1 block text-xs text-muted">You can still open courses in both languages.</span>
              </fieldset>
            )}
            <label className="block">
              <span className="mb-1 block text-sm text-ink-2">Password</span>
              <PasswordInput
               
                className={field}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                minLength={mode === "signup" ? 8 : undefined}
                required
              />
              <span className="mt-1 block text-xs text-muted">{mode === "signup" ? "At least 8 characters." : "Forgot it? Contact support: they can give you a new one."}</span>
            </label>
            <RememberPassword checked={remember} onChange={setRemember} />
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-lg bg-primary text-sm font-bold text-on-primary transition hover:bg-primary-hover disabled:opacity-60"
            >
              {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-muted">
            {mode === "signup" ? "Already have a learning account? " : "New here? "}
            <button type="button" className="font-semibold text-ink underline" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(""); }}>
              {mode === "signup" ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
        <p className="mt-4 text-center text-xs text-muted">
          For courses only. It is separate from a hotspot business account. Running a hotspot business? <Link href="/login" className="underline">Sign in to HotspotPro</Link>.
        </p>
      </div>
    </main>
  );
}
