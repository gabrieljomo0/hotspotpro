"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import {
  FormEvent,
  Suspense,
  useEffect,
  useState,
} from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { InstallAppButton } from "@/components/InstallAppButton";

type LinkInfo = { name: string; email: string } | null;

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

  const [dark, setDark] = useState(false);
  const [showPassword, setShowPassword] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    password: "",
    setupCode: "",
  });

  // Asks the server whether the owner account still has to be created (first visit
  // to a new site) and whether it needs the server's setup code.
  const [accountType, setAccountType] = useState<"owner" | "installer">(searchParams.get("as") === "installer" ? "installer" : "owner");
  const [setup, setSetup] = useState<{ firstAccount: boolean; signupOpen: boolean; needsSetupCode: boolean } | null>(null);
  useEffect(() => {
    const stored = localStorage.getItem("hotspotpro-theme") ?? localStorage.getItem("hotspotpro-public-theme");
    setDark(stored === "dark");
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
      if (registerMode) {
        if (form.password.length < 8) {
          setError("The password must be at least 8 characters.");
          return;
        }
        if (form.phone.replace(/[^0-9]/g, "").length < 9 && !form.email.trim()) {
          setError("Enter your phone number.");
          return;
        }
        const created = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            phone: form.phone,
            email: form.email.trim() || undefined,
            password: form.password,
            setupCode: form.setupCode || undefined,
            accountType: setup?.firstAccount ? undefined : accountType,
          }),
        });
        const createdResult = await created.json().catch(() => ({}));
        if (!created.ok) {
          setError(createdResult.message ?? "Could not create the account.");
          return;
        }
        try {
          window.sessionStorage.setItem("hotspotpro:currencyCheck", "1");
          const signIn = form.phone.trim() || form.email.trim();
          const mailed = `Account created. Sign in with ${signIn} and your password.`;
          // (An installer has no dashboard of their own; the note would show up inside their first client's.)
          if (createdResult.role !== "installer") window.sessionStorage.setItem("hotspotpro:welcome", mailed);
        } catch {
          // Storage blocked — the check is simply skipped.
        }
        if (!(await sessionWorks())) return;
        purgeLocalCache();
        window.location.assign(createdResult.role === "installer" ? `/installer-portal/${encodeURIComponent(createdResult.installerId)}` : "/dashboards");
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
      purgeLocalCache(); // never show or upload another account's cached data

      // The server has signed this visitor in. The page is reloaded (instead
      // of client-side navigation) so the app starts fresh with the saved
      // data from the server for this user.
      const requested = searchParams.get("next");
      // Only same-site paths (never another website) are accepted.
      const next = requested && requested.startsWith("/") && !requested.startsWith("//") ? requested : null;

      if (result.role === "agent") {
        actAsAgent(result.agentId);
        window.location.assign(next || `/agent-portal/${result.agentId}`);
        return;
      }

      if (result.role === "installer") {
        window.location.assign(next || `/installer-portal/${result.installerId}`);
        return;
      }

      // Tell the dashboard an admin just signed in, so it can check whether
      // the currency still suits where they are (see CurrencyGate).
      try {
        window.sessionStorage.setItem("hotspotpro:currencyCheck", "1");
      } catch {
        // Storage blocked — the check is simply skipped.
      }

      window.location.assign(next || "/dashboards");
    } catch {
      setError(
        "Unable to connect to the login service.",
      );
    } finally {
      setLoading(false);
    }
  }

  const input =
    "w-full rounded-lg border border-[#d4d4d4] bg-white px-3 py-3 text-base text-[#1a1a1a] outline-none focus:border-[#1a1a1a]";

  return (
    <main id="dashboard-root" className={`flex min-h-screen items-center justify-center bg-[#f4f4f4] px-5 py-10 text-[#1a1a1a] ${dark ? "dark" : ""}`}>
      <div className="w-full max-w-sm rounded-lg border border-[#e6e6e6] bg-white p-8">
        <p className="text-lg font-bold text-[#1a1a1a]">HotspotPro</p>

        <h1 className="mt-6 text-2xl font-bold text-[#1a1a1a]">
          {registerMode
            ? signupClosed
              ? "Sign-up is closed"
              : setup?.firstAccount
                ? "Create your account"
                : "Create your account"
            : agentLinkMode
              ? linkedAgent
                ? `Hi ${linkedAgent.name.split(" ")[0]}`
                : "Agent sign in"
              : "Sign in"}
        </h1>

        {agentLinkMode && (
          <p className="mt-1 text-sm text-[#737373]">Enter your password to continue.</p>
        )}

        {agentLinkMode && storeReady && !linkedAgent && (
          <div
            data-testid="agent-link-invalid"
            className="mt-5 rounded-lg border border-red-200 bg-[#f3f1ec] p-3 text-sm text-[#1a1a1a]"
          >
            This link isn&apos;t valid on this device. Ask your admin for a new one.
          </div>
        )}

        {registerMode && !signupClosed && setup?.firstAccount && (
          <p className="mt-1 text-sm text-[#737373]">This first account becomes the site&apos;s super admin.</p>
        )}

        {reasonMessage && !error && (
          <p className="mt-5 rounded-lg bg-[#f3f1ec] p-3 text-sm text-[#1a1a1a]">{reasonMessage}</p>
        )}

        {signupClosed && (
          <div className="mt-5 rounded-lg border border-[#d4d4d4] bg-[#f7f7f7] p-3 text-sm text-[#525252]">
            New sign-ups are switched off on this site. Sign in if you already have an account, or ask the administrator
            to create one for you.
          </div>
        )}

        {!registerMode && !agentLinkMode && setup?.firstAccount && (
          <div className="mt-5 rounded-lg border border-[#d4d4d4] bg-[#f7f7f7] p-3 text-sm text-[#525252]">
            No account exists yet.{" "}
            <Link href="/login?mode=register" className="font-semibold text-[#1a1a1a] hover:underline">
              Create your account
            </Link>{" "}
            to get started.
          </div>
        )}

        <form onSubmit={handleSubmit} className={`mt-6 space-y-4 ${signupClosed ? "hidden" : ""}`}>
          {registerMode && (
            <>
              {!setup?.firstAccount && (
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account type">
                  {([
                    ["owner", "My own WiFi business", "Run your hotspot and sell vouchers"],
                    ["installer", "I'm an installer", "Set up WiFi businesses for clients"],
                  ] as const).map(([key, title, hint]) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={accountType === key}
                      data-testid={`account-type-${key}`}
                      onClick={() => setAccountType(key)}
                      className={`rounded-xl border-2 p-3 text-left transition ${accountType === key ? "border-[#1a1a1a] bg-[#f4f4f4]" : "border-[#e6e6e6] hover:border-[#a3a3a3]"}`}
                    >
                      <span className="block text-sm font-bold text-[#1a1a1a]">{title}</span>
                      <span className="block text-[11px] text-[#737373]">{hint}</span>
                    </button>
                  ))}
                </div>
              )}
              <label className="block">
                <span className="mb-1 block text-sm text-[#525252]">Full name</span>
                <input
                  required
                  autoComplete="name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  className={input}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-[#525252]">Phone (WhatsApp)</span>
                <input
                  type="tel"
                  data-testid="signup-phone"
                  autoComplete="tel"
                  placeholder="024 123 4567"
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  className={input}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-[#525252]">Email (optional)</span>
                <input
                  type="email"
                  data-testid="login-email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  className={input}
                />
              </label>
            </>
          )}

          {!registerMode && (
            <label className="block">
              <span className="mb-1 block text-sm text-[#525252]">{agentLinkMode ? "Email" : "Email or phone"}</span>
              <input
                required
                type="text"
                inputMode={agentLinkMode ? "email" : "text"}
                data-testid="login-email"
                autoComplete="username"
                readOnly={agentLinkMode}
                value={agentLinkMode ? linkedAgent?.email ?? "" : form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                className={`${input} ${agentLinkMode ? "bg-[#f7f7f7] text-[#737373]" : ""}`}
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-sm text-[#525252]">Password</span>
            <div className="relative">
              <input
                required
                type={showPassword ? "text" : "password"}
                data-testid="login-password"
                autoComplete={registerMode ? "new-password" : "current-password"}
                minLength={registerMode ? 8 : undefined}
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                className={`${input} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#a3a3a3] hover:text-[#525252]"
                aria-label="Show or hide password"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          {registerMode && <p className="-mt-2 text-xs text-[#a3a3a3]">At least 8 characters. {accountType === "installer" && !setup?.firstAccount ? "Next you add your clients and build their WiFi businesses." : "Your business details come next, before you add a router."}</p>}

          {registerMode && setup?.needsSetupCode && (
            <label className="block">
              <span className="mb-1 block text-sm text-[#525252]">Setup code</span>
              <input
                required
                value={form.setupCode}
                onChange={(event) => setForm({ ...form, setupCode: event.target.value })}
                className={input}
              />

            </label>
          )}

          {error && (
            <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#f3f1ec] p-3 text-sm text-[#1a1a1a]">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || (agentLinkMode && !linkedAgent)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1a1a1a] px-4 py-3 text-base font-semibold text-white hover:bg-[#111111] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && <Loader2 size={18} className="animate-spin" />}
            {registerMode ? "Create account" : "Sign in"}
          </button>
        </form>

        {!agentLinkMode && (
          <p className="mt-5 text-center text-sm text-[#737373]">
            {registerMode ? "Have an account? " : setup?.signupOpen === false ? "" : "No account? "}
            {(registerMode || setup?.signupOpen !== false) && (
              <Link
                href={registerMode ? "/login" : "/login?mode=register"}
                className="font-semibold text-[#1a1a1a] hover:underline"
              >
                {registerMode ? "Sign in" : "Create one"}
              </Link>
            )}
          </p>
        )}
      </div>
      {/* Install stays at the bottom of the site only; users can close it. */}
      <InstallAppButton />
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f4f4f4]">
          <Loader2 className="h-9 w-9 animate-spin text-[#1a1a1a]" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}