"use client";

// Account: you, the person signed in. Your name and phone (what agents and your team see), and how you sign in
// (email and password, saved on the server). Business details are under Settings → General.

import { useEffect, useState } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import Link from "next/link";
import { ArrowUpRight, KeyRound, Mail, Phone, ShieldCheck, Store, UserRound } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { useMe } from "@/components/dashboard/shared/useMe";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";
const card = "rounded-2xl border border-line bg-surface p-6 shadow-sm";

type Profile = { businessName: string; country: string; location: string; email: string };

export default function AccountPage() {
  const { currentAgent, branding, updateAgentProfile, showToast } = useDashboard();
  const me = useMe();
  // Staff and installers sign in with their own login, managed elsewhere.
  const ownLogin = !!me && me.role === "admin" && !me.staff && !me.installerView;

  const [name, setName] = useState(currentAgent.name);
  const [phone, setPhone] = useState(currentAgent.phone ?? "");
  const profileDirty = name.trim() !== currentAgent.name || phone.trim() !== (currentAgent.phone ?? "");

  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState("");
  // The email is saved with the business profile, which needs the country and town filled in first.
  const canEmail = !!profile && !!profile.country && (profile.location ?? "").trim().length >= 2;
  const [emailBusy, setEmailBusy] = useState(false);
  useEffect(() => {
    if (!ownLogin) return;
    let stop = false;
    void fetch("/api/business/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p: Profile | null) => {
        if (stop || !p) return;
        setProfile(p);
        setEmail(p.email);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [ownLogin]);

  const [pw, setPw] = useState({ current: "", next: "", again: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const pwProblem =
    pw.next && pw.next.length < 8 ? "At least 8 characters." : pw.again && pw.again !== pw.next ? "The two new passwords are not the same." : "";

  function saveProfile() {
    updateAgentProfile(currentAgent.id, { name: name.trim() || currentAgent.name, phone: phone.trim() || null });
  }

  async function saveEmail() {
    if (!profile) return;
    setEmailBusy(true);
    const res = await fetch("/api/business/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ businessName: profile.businessName, country: profile.country, location: profile.location, email: email.trim() }),
    }).catch(() => null);
    setEmailBusy(false);
    const data = (await res?.json().catch(() => null)) as (Profile & { message?: string }) | null;
    if (!res?.ok) {
      showToast(data?.message ?? "Could not change the email. Try again.");
      return;
    }
    setProfile(data);
    setEmail(data?.email ?? email.trim());
    updateAgentProfile(currentAgent.id, { email: email.trim() });
    showToast("Sign-in email changed. Use it next time you sign in.");
  }

  async function savePassword() {
    setPwBusy(true);
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }),
    }).catch(() => null);
    setPwBusy(false);
    const data = (await res?.json().catch(() => null)) as { message?: string } | null;
    if (!res?.ok) {
      showToast(data?.message ?? "Could not change the password. Try again.");
      return;
    }
    setPw({ current: "", next: "", again: "" });
    showToast("Password changed.");
  }

  const initials = (currentAgent.name || "?")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <section className="w-full" data-testid="account-page">
      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-xl font-black text-on-primary">{initials}</span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black text-ink">{currentAgent.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{me?.staff ? me.staff.roleName : "Owner"}</span>
            {branding.businessName && (
              <span className="flex items-center gap-1">
                <Store size={13} /> {branding.businessName}
              </span>
            )}
            {profile?.email && (
              <span className="flex items-center gap-1">
                <Mail size={13} /> {profile.email}
              </span>
            )}
          </p>
        </div>
        <Link href="/dashboards/settings" className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
          Business details <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className={`grid gap-5 ${ownLogin ? "lg:grid-cols-3" : "lg:grid-cols-1 lg:max-w-xl"}`}>
        <article className={card} data-testid="account-profile">
          <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
            <UserRound size={18} /> You
            <InfoTip label="Where your name shows">
              Your name shows in the top bar, on activity records, and as the sender of chats and messages to your agents. Your phone is for your team; customers
              see the business support numbers from Settings → General.
            </InfoTip>
          </h3>
          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-ink-2">Full name</span>
              <input data-testid="account-name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
            </label>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><Phone size={14} /> Phone</span>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Optional" className={input} />
            </label>
          </div>
          <div className="mt-5 flex justify-end">
            <button type="button" data-testid="account-save" disabled={!profileDirty} onClick={saveProfile} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
              Save
            </button>
          </div>
        </article>

        {ownLogin && (
          <article className={card} data-testid="account-email">
            <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
              <Mail size={18} /> Sign-in email
              <InfoTip label="About your sign-in email">
                The email you sign in with, and where password resets and billing emails go. Changing it takes effect at your next sign-in.
              </InfoTip>
            </h3>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-sm font-semibold text-ink-2">Email</span>
              <input type="email" data-testid="account-login-email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!canEmail} className={input} />
            </label>
            {profile && !canEmail && <p className="mt-2 text-xs text-muted">Finish your business profile first (asked before your first router), then change it here.</p>}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={!canEmail || emailBusy || !email.trim() || email.trim().toLowerCase() === profile?.email}
                onClick={() => void saveEmail()}
                className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40"
              >
                {emailBusy ? "Saving…" : "Change email"}
              </button>
            </div>
          </article>
        )}

        {ownLogin && (
          <article className={card} data-testid="account-password">
            <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
              <KeyRound size={18} /> Password
            </h3>
            <div className="mt-5 space-y-3">
              <PasswordInput autoComplete="current-password" aria-label="Current password" placeholder="Current password" value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} className={input} />
              <PasswordInput autoComplete="new-password" aria-label="New password" placeholder="New password (8+ characters)" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} className={input} />
              <PasswordInput autoComplete="new-password" aria-label="New password again" placeholder="New password again" value={pw.again} onChange={(e) => setPw((p) => ({ ...p, again: e.target.value }))} className={input} />
              {pwProblem && <p className="text-xs font-semibold text-red-600">{pwProblem}</p>}
            </div>
            <div className="mt-5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <ShieldCheck size={14} /> Stored safely
              </span>
              <button
                type="button"
                data-testid="account-password-save"
                disabled={pwBusy || !pw.current || pw.next.length < 8 || pw.next !== pw.again}
                onClick={() => void savePassword()}
                className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40"
              >
                {pwBusy ? "Saving…" : "Change password"}
              </button>
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
