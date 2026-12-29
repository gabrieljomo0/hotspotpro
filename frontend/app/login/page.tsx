"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, Wifi } from "lucide-react";
import {
  FormEvent,
  Suspense,
  useEffect,
  useState,
} from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { isCurrencyCode, setCurrencySettings } from "@/components/dashboard/shared/currency";
import { REGIONS } from "@/lib/regions";
import { InstallAppButton } from "@/components/InstallAppButton";
import { RememberPassword } from "@/components/shared/RememberPassword";
import { rememberSignIn, rememberedLogin, savedPassword } from "@/lib/savedLogin";

type LinkInfo = { name: string; email: string } | null;

/** A path on this site to open after signing in; anything that leads to another website is refused. */
function sameSitePath(path: string | null): string | null {
  if (!path || !path.startsWith("/")) return null;
  try {
    const url = new URL(path, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

function LoginForm() {
  const searchParams = useSearchParams();
  // Sign-in is checked by the server (/api/auth/login) for everybody: the
  // owner, agents and installers. The agent list is only read here for the
  // "is agent sign-in switched on" policy, once the server has accepted them.
  const { actAsAgent } = useDashboard();

  // A per-agent link (/login?agent=<id>) leads to ONE agent's sign-in: the
  // email is filled in and locked, and only that agent's password is
  // accepted — nobody else (admin, installer, another agent) can use it.
  const agentLinkId = searchParams.get("agent");
  const agentLinkMode = Boolean(agentLinkId);
  const [linkedAgent, setLinkedAgent] = useState<LinkInfo>(null);
  const [linkChecked, setLinkChecked] = useState(false);

  useEffect(() => {
    if (!agentLinkId) return;
    let cancelled = false;
    fetch(`/api/auth/agent-link/${encodeURIComponent(agentLinkId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled) setLinkedAgent(data?.found ? { name: data.name || "there", email: data.email } : null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLinkChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [agentLinkId]);
  const storeReady = linkChecked;

  const registerMode =
    searchParams.get("mode") === "register";

  // A referral link (/login?mode=register&ref=CODE): remembered on this device so it still counts
  // if they look around first, and sent with the sign-up.
  const fromLink = (searchParams.get("ref") ?? "").trim().slice(0, 32);
  const [storedRef] = useState(() => {
    try {
      return typeof window === "undefined" ? "" : window.localStorage.getItem("hotspotpro:ref") ?? "";
    } catch {
      return "";
    }
  });
  const referralCode = fromLink || storedRef;
  useEffect(() => {
    try {
      if (fromLink) window.localStorage.setItem("hotspotpro:ref", fromLink);
    } catch {
      /* private mode: the link still works for this visit */
    }
  }, [fromLink]);

  // The dashboard theme this browser last picked (white & yellow until one is picked).
  const [theme, setTheme] = useState<"yellow" | "blue" | "dark" | "navy">("yellow");
  const [showPassword, setShowPassword] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [form, setForm] = useState({
    name: "",
    country: "",
    phone: "",
    email: "",
    password: "",
    setupCode: "",
    businessName: "",
    nameOnVouchers: true,
  });

  // "Remember password": the email or phone comes back by itself, and the password from the phone's own password
  // manager. They still press Sign in, so signing out really signs out.
  const [remember, setRemember] = useState(true);
  // Just chose a new password: the one the phone has saved is the old one.
  const justChanged = searchParams.get("changed") === "1";
  const linkedEmail = linkedAgent?.email ?? "";
  useEffect(() => {
    if (registerMode || (agentLinkMode && !linkedEmail)) return;
    let gone = false;
    const { on, login } = rememberedLogin();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what this phone remembers is only known in the browser
    setRemember(on);
    if (!agentLinkMode && login) setForm((f) => (f.email ? f : { ...f, email: login }));
    if (!on || !login || justChanged) return;
    void savedPassword().then((saved) => {
      if (gone || !saved || (agentLinkMode && saved.login.toLowerCase() !== linkedEmail.toLowerCase())) return;
      setForm((f) => (f.password || (f.email && f.email !== login) ? f : { ...f, email: agentLinkMode ? f.email : saved.login, password: saved.password }));
    });
    return () => {
      gone = true;
    };
  }, [registerMode, agentLinkMode, linkedEmail, justChanged]);

  // Asks the server whether the owner account still has to be created (first visit
  // to a new site) and whether it needs the server's setup code.
  const [setup, setSetup] = useState<{ firstAccount: boolean; signupOpen: boolean; needsSetupCode: boolean } | null>(null);
  useEffect(() => {
    const stored = localStorage.getItem("hotspotpro-theme");
    setTheme(stored === "dark" || stored === "blue" || stored === "navy" ? stored : "yellow");
    // The country this phone or computer is set to, as a start; they can change it.
    // Windows in Ghana says Atlantic/Reykjavik (its one name for all of GMT without summer time).
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone.replace("Atlantic/Reykjavik", "Africa/Accra");
    const here = REGIONS.find((r) => r.timezone === zone)?.country;
    if (here) setForm((f) => ({ ...f, country: f.country || here }));
  }, []);
  useEffect(() => {
    if (agentLinkId) return;
    let cancelled = false;
    fetch("/api/auth/setup")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data) setSetup({ firstAccount: Boolean(data.firstAccount), signupOpen: data.signupOpen !== false, needsSetupCode: Boolean(data.needsSetupCode) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [agentLinkId]);
  const place = REGIONS.find((r) => r.country === form.country);
  // Everybody signs up with an email or phone number only and gets a link to choose a password.
  // The very first account of a new site (the super admin) uses the full form.
  const fullForm = registerMode && !!setup?.firstAccount;
  const quickForm = registerMode && !fullForm;
  const byPhone = quickForm && /^[+(0-9]/.test(form.email.trim()) && !form.email.includes("@");
  const [sentTo, setSentTo] = useState<{ how: string; to: string } | null>(null);
  const signupClosed = registerMode && setup?.signupOpen === false;

  // The website's guard sent this visitor back here: say why instead of a silent bounce.
  const redirectReason = searchParams.get("reason");
  const reasonMessage =
    redirectReason === "backend-down"
      ? "The website cannot reach the HotspotPro backend. Make sure the backend window is running (it shows \"HotspotPro backend is running\") and try again."
      : redirectReason === "suspended"
        ? "This account has been suspended. Contact the platform administrator."
        : redirectReason === "rejected"
        ? "You signed in, but the server did not accept your login cookie. Sign in again; if this repeats, clear this site's cookies and try once more."
        : null;

  // After a successful sign-in/sign-up, confirm the browser really kept the login
  // before moving on, so a lost cookie shows a clear message instead of a loop.
  async function sessionWorks() {
    try {
      const check = await fetch("/api/auth/me", { cache: "no-store" });
      const data = check.ok ? await check.json() : null;
      if (data?.authenticated) return true;
      setError(
        "You were signed in, but your browser did not keep the login (the next page cannot see it). Use the same address you opened (for example http://localhost:3000), allow cookies for this site, then try again.",
      );
      return false;
    } catch {
      setError("Signed in, but the website could not reach the backend to confirm it. Check that the backend window is still running.");
      return false;
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      if (quickForm) {
        const wanted = sameSitePath(searchParams.get("next"));
        const r = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ login: form.email.trim(), country: form.country || undefined, ref: referralCode || undefined, next: wanted ?? undefined }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) setError(data.message ?? "Could not create the account. Try again.");
        else if (data.link) window.location.assign(sameSitePath(data.link) ?? "/login");
        else setSentTo({ how: data.sent, to: data.to });
        return;
      }
      if (registerMode) {
        if (form.password.length < 8) {
          setError("The password must be at least 8 characters.");
          return;
        }
        if (!form.email.trim()) {
          setError("Enter your email.");
          return;
        }
        const created = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            country: form.country,
            phone: form.phone,
            email: form.email.trim() || undefined,
            businessName: form.businessName.trim() || undefined,
            showNameOnVouchers: form.businessName.trim() ? form.nameOnVouchers : undefined,
            password: form.password,
            setupCode: form.setupCode || undefined,
            ref: referralCode || undefined,
          }),
        });
        const createdResult = await created.json().catch(() => ({}));
        if (!created.ok) {
          setError(createdResult.message ?? "Could not create the account.");
          return;
        }
        try {
          window.localStorage.removeItem("hotspotpro:ref");
          const signIn = form.email.trim();
          const mailed = `Account created. You are signed in. Next time, sign in with ${signIn} and your password.`;
          window.sessionStorage.setItem("hotspotpro:welcome", mailed);
        } catch {
          // Storage blocked — the check is simply skipped.
        }
        if (!(await sessionWorks())) return;
        purgeLocalCache();
        // Prices in the money of the country they chose.
        if (place && isCurrencyCode(place.currency)) setCurrencySettings({ code: place.currency, mode: "manual" });
        // e.g. Register as an installer → straight to the application page. Same-site paths only.
        const wanted = searchParams.get("next");
        window.location.assign(sameSitePath(wanted) ?? "/dashboards");
        return;
      }

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: agentLinkMode ? undefined : form.email,
          agentId: agentLinkId ?? undefined,
          password: form.password,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        setError(result.message ?? "The email, phone or password is incorrect.");
        return;
      }

      if (!(await sessionWorks())) return;
      await rememberSignIn(remember, agentLinkMode ? linkedEmail : form.email.trim(), form.password);
      purgeLocalCache(); // never show or upload another account's cached data

      // The server has signed this visitor in. The page is reloaded (instead
      // of client-side navigation) so the app starts fresh with the saved
      // data from the server for this user.
      const requested = searchParams.get("next");
      // Only same-site paths (never another website) are accepted.
      const next = sameSitePath(requested);

      if (result.role === "agent") {
        actAsAgent(result.agentId);
        window.location.assign(next || `/agent-portal/${result.agentId}`);
        return;
      }

      // Tell the dashboard an admin just signed in, so it can check whether
      // the currency still suits where they are (see CurrencyGate).
      try {
        window.sessionStorage.setItem("hotspotpro:currencyCheck", "1");
      } catch {
        // Storage blocked — the check is simply skipped.
      }

      // The platform owner starts in the super admin; everyone else in their own dashboard.
      window.location.assign(next || (result.super ? "/super-admin" : "/dashboards"));
    } catch {
      setError(
        "Unable to connect to the login service.",
      );
    } finally {
      setLoading(false);
    }
  }

  const input =
    "peer h-14 w-full rounded-md border border-line-strong bg-surface px-4 text-base text-ink outline-none placeholder:text-transparent focus:border-ink focus:ring-1 focus:ring-ink focus:placeholder:text-faint";
  // The field name sits inside the box, then moves up onto the border while typing.
  const floatLabel =
    "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 bg-surface px-1 text-base text-muted transition-all peer-focus:top-0 peer-focus:text-xs peer-focus:text-ink peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:text-xs";

  return (
    <main id="dashboard-root" data-theme={theme} className={`flex min-h-screen flex-col items-center bg-surface text-ink md:justify-center md:bg-soft md:px-5 md:py-10 ${theme === "dark" || theme === "navy" ? "dark" : ""}`}>
      <div className="w-full max-w-[450px] bg-surface px-6 py-10 sm:px-10 md:rounded-[28px] md:px-10 md:py-12 md:shadow-sm">
        <div>
        <Link href="/" className="mx-auto flex w-fit items-center gap-2" aria-label="HotspotPro home">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary">
            <Wifi className="h-6 w-6" strokeWidth={2.4} />
          </span>
          <span className="text-base font-bold leading-none text-ink">HotspotPro</span>
        </Link>

        <h1 className="mt-7 text-center text-3xl font-normal tracking-tight text-ink">
          {registerMode
            ? signupClosed
              ? "Sign-up is closed"
              : sentTo
                ? sentTo.how === "email" ? "Check your email" : `Check your ${sentTo.how}`
                : "Create your account"
            : agentLinkMode
              ? linkedAgent
                ? `Hi ${linkedAgent.name.split(" ")[0]}`
                : "Agent sign in"
              : "Sign in"}
        </h1>

        {agentLinkMode && (
          <p className="mt-3 text-center text-base text-ink-2">Enter your password to continue.</p>
        )}

        {quickForm && !signupClosed && !sentTo && (
          <p className="mt-3 text-center text-base text-ink-2">Use your email or phone number. Then you create your password.</p>
        )}

        {registerMode && !signupClosed && setup?.firstAccount && (
          <p className="mt-3 text-center text-base text-ink-2">This first account becomes the site&apos;s super admin.</p>
        )}
        </div>

        <div className="mt-8">
        {agentLinkMode && storeReady && !linkedAgent && (
          <div
            data-testid="agent-link-invalid"
            className="mb-5 rounded-lg border border-red-200 bg-tint p-3 text-sm text-ink"
          >
            This link isn&apos;t valid on this device. Ask your admin for a new one.
          </div>
        )}

        {justChanged && !error && !registerMode && (
          <p data-testid="password-changed" className="mb-5 rounded-lg bg-tint p-3 text-sm text-ink">Your new password is saved. Sign in with it.</p>
        )}

        {reasonMessage && !error && (
          <p className="mb-5 rounded-lg bg-tint p-3 text-sm text-ink">{reasonMessage}</p>
        )}

        {signupClosed && (
          <div className="mb-5 rounded-lg border border-line-strong bg-soft-2 p-3 text-sm text-ink-2">
            New sign-ups are switched off on this site. Sign in if you already have an account, or ask the administrator
            to create one for you.
          </div>
        )}

        {!registerMode && !agentLinkMode && setup?.firstAccount && (
          <div className="mb-5 rounded-lg border border-line-strong bg-soft-2 p-3 text-sm text-ink-2">
            No account exists yet.{" "}
            <Link href="/login?mode=register" className="font-semibold text-ink hover:underline">
              Create your account
            </Link>{" "}
            to get started.
          </div>
        )}

        {sentTo && (
          <div className="space-y-5 text-center" data-testid="signup-sent">
            <p className="text-base text-ink-2">
              We sent a link to <strong className="break-words text-ink">{sentTo.to}</strong>. Open it to create your password. It works for 24 hours.
            </p>
            {sentTo.how === "email" && <p className="text-sm text-muted">Not there? Look in your spam folder too.</p>}
            <button type="button" onClick={() => { setSentTo(null); setError(""); }} className="text-sm font-semibold text-ink hover:underline">
              Send it again or use another
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className={`space-y-5 ${signupClosed || sentTo ? "hidden" : ""}`}>
          {registerMode && referralCode && (
            <p data-testid="referral-note" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              You were invited with referral code <strong>{referralCode.toUpperCase()}</strong>.
            </p>
          )}
          {fullForm && (
            <>
              <label className="relative block">
                <select
                  required
                  data-testid="signup-country"
                  autoComplete="country-name"
                  value={form.country}
                  onChange={(event) => setForm({ ...form, country: event.target.value })}
                  className={input}
                >
                  <option value="">Choose…</option>
                  {REGIONS.map((r) => <option key={r.country} value={r.country}>{r.country}</option>)}
                </select>
                <span className="pointer-events-none absolute left-3 top-0 -translate-y-1/2 bg-surface px-1 text-xs text-muted">Country</span>
              </label>
              <label className="relative block">
                <input
                  type="tel"
                  data-testid="signup-phone"
                  autoComplete="tel"
                  placeholder={!place || place.country === "Ghana" ? "024 123 4567" : `+${place.dialCode} …`}
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  className={input}
                />
                <span className={floatLabel}>Phone number (WhatsApp, optional)</span>
              </label>
              <label className="relative block">
                <input
                  placeholder=" "
                  required
                  type="email"
                  data-testid="login-email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  className={input}
                />
                <span className={floatLabel}>Email</span>
              </label>
              <label className="relative block">
                <input
                  placeholder=" "
                  required
                  autoComplete="name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  className={input}
                />
                <span className={floatLabel}>Full name</span>
              </label>
              <label className="relative block">
                <input
                  data-testid="signup-company"
                  autoComplete="organization"
                  maxLength={60}
                  placeholder="e.g. FastNet WiFi"
                  value={form.businessName}
                  onChange={(event) => setForm({ ...form, businessName: event.target.value })}
                  className={input}
                />
                <span className={floatLabel}>Company name (optional)</span>
              </label>
              {form.businessName.trim() && (
                <label className="-mt-1 flex cursor-pointer items-center gap-2 text-sm text-ink-2">
                  <input
                    type="checkbox"
                    data-testid="signup-company-on-vouchers"
                    checked={form.nameOnVouchers}
                    onChange={(event) => setForm({ ...form, nameOnVouchers: event.target.checked })}
                    className="h-4 w-4 accent-[var(--color-primary)]"
                  />
                  Show it on the vouchers I print
                </label>
              )}
            </>
          )}

          {!fullForm && (
            <label className="relative block">
              <input
                placeholder=" "
                required
                type="text"
                inputMode={agentLinkMode ? "email" : "text"}
                data-testid="login-email"
                autoComplete="username"
                readOnly={agentLinkMode}
                value={agentLinkMode ? linkedAgent?.email ?? "" : form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className={`${input} ${agentLinkMode ? "bg-soft-2 text-muted" : ""}`}
              />
              <span className={floatLabel}>{agentLinkMode ? "Email" : "Email or phone number"}</span>
            </label>
          )}

          {byPhone && !form.email.trim().startsWith("+") && (
            <label className="relative block">
              <select
                required
                data-testid="signup-country"
                autoComplete="country-name"
                value={form.country}
                onChange={(event) => setForm({ ...form, country: event.target.value })}
                className={input}
              >
                <option value="">Choose…</option>
                {REGIONS.map((r) => <option key={r.country} value={r.country}>{r.country} (+{r.dialCode})</option>)}
              </select>
              <span className="pointer-events-none absolute left-3 top-0 -translate-y-1/2 bg-surface px-1 text-xs text-muted">Country of this number</span>
            </label>
          )}

          {!quickForm && <label className="relative block">
            <div className="relative">
              <input
                placeholder=" "
                required
                type={showPassword ? "text" : "password"}
                data-testid="login-password"
                autoComplete={registerMode ? "new-password" : "current-password"}
                minLength={registerMode ? 8 : undefined}
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                className={`${input} pr-11`}
              />
              <span className={floatLabel}>Password</span>
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-faint hover:text-ink-2"
                aria-label="Show or hide password"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>}

          {!registerMode && (
            <p className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <RememberPassword checked={remember} onChange={setRemember} />
              <Link href={agentLinkId ? `/forgot-password?agent=${encodeURIComponent(agentLinkId)}` : "/forgot-password"} data-testid="forgot-link" className="font-semibold text-ink hover:underline">
                Forgot password?
              </Link>
            </p>
          )}

          {fullForm && <p className="-mt-3 px-1 text-xs text-muted">At least 8 characters.</p>}

          {fullForm && setup?.needsSetupCode && (
            <label className="relative block">
              <input
                placeholder=" "
                required
                value={form.setupCode}
                onChange={(event) => setForm({ ...form, setupCode: event.target.value })}
                className={input}
              />
              <span className={floatLabel}>Setup code</span>

            </label>
          )}

          {error && (
            <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-tint p-3 text-sm text-ink">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || (agentLinkMode && !linkedAgent)}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-base font-semibold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && <Loader2 size={18} className="animate-spin" />}
            {quickForm ? "Continue" : registerMode ? "Create account" : "Sign in"}
          </button>
          {!agentLinkMode && (registerMode || setup?.signupOpen !== false) && (
            <p className="text-center text-sm text-muted">
              {registerMode ? "Have an account? " : "New here? "}
              <Link href={registerMode ? "/login" : "/login?mode=register"} className="font-semibold text-ink hover:underline">
                {registerMode ? "Sign in" : "Create account"}
              </Link>
            </p>
          )}
        </form>

        </div>
      </div>
      <nav className="flex w-full max-w-[450px] justify-end gap-6 px-6 py-4 text-xs text-muted sm:px-10 md:px-2">
        <Link href="/" className="hover:text-ink">Home</Link>
        <Link href="/privacy" className="hover:text-ink">Privacy</Link>
        <Link href="/terms" className="hover:text-ink">Terms</Link>
      </nav>
      {/* Install stays at the bottom of the site only; users can close it. */}
      <InstallAppButton />
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-soft">
          <Loader2 className="h-9 w-9 animate-spin text-ink" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}