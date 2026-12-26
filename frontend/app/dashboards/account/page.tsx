"use client";

// Account: you, the person signed in. Your name and phone (what agents and your team see), and how you sign in
// (up to 3 emails, any of them signs in, and a password; saved on the server). Business details are under Settings → General.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import Link from "next/link";
import { ArrowUp, ArrowUpRight, KeyRound, LogOut, Mail, Phone, Plus, ShieldCheck, Store, Trash2, UserRound } from "lucide-react";

import { signOutAndLeave } from "@/lib/signOut";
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
  // Sign-in emails (up to 3): the first is the primary; any of them signs in.
  const [savedEmails, setSavedEmails] = useState<string[]>([]);
  const [emails, setEmails] = useState<string[]>([""]);
  const [hasPassword, setHasPassword] = useState(true);
  const [emailPw, setEmailPw] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  useEffect(() => {
    if (!ownLogin) return;
    let stop = false;
    void fetch("/api/business/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p: Profile | null) => {
        if (!stop && p) setProfile(p);
      })
      .catch(() => undefined);
    void fetch("/api/auth/emails", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { emails: string[]; hasPassword: boolean } | null) => {
        if (stop || !d) return;
        setSavedEmails(d.emails);
        setEmails(d.emails.length ? d.emails : [""]);
        setHasPassword(d.hasPassword);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [ownLogin]);
  const cleanEmails = emails.map((e) => e.trim().toLowerCase()).filter(Boolean);
  const emailsDirty = cleanEmails.join(",") !== savedEmails.join(",");

  const [pw, setPw] = useState({ current: "", next: "", again: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const pwProblem =
    pw.next && pw.next.length < 8 ? "At least 8 characters." : pw.again && pw.again !== pw.next ? "The two new passwords are not the same." : "";

  function saveProfile() {
    updateAgentProfile(currentAgent.id, { name: name.trim() || currentAgent.name, phone: phone.trim() || null });
  }

  async function saveEmails() {
    setEmailBusy(true);
    const res = await fetch("/api/auth/emails", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ emails: cleanEmails, currentPassword: emailPw }),
    }).catch(() => null);
    setEmailBusy(false);
    const data = (await res?.json().catch(() => null)) as { emails?: string[]; message?: string } | null;
    if (!res?.ok || !data?.emails) {
      showToast(data?.message ?? "Could not save the emails. Try again.");
      return;
    }
    setSavedEmails(data.emails);
    setEmails(data.emails);
    setEmailPw("");
    setProfile((p) => (p ? { ...p, email: data.emails![0] } : p));
    updateAgentProfile(currentAgent.id, { email: data.emails[0] });
    showToast("Emails saved. You can sign in with any of them.");
  }

  async function savePassword() {
    setPwBusy(true);
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: hasPassword ? pw.current : undefined, newPassword: pw.next }),
    }).catch(() => null);
    setPwBusy(false);
    const data = (await res?.json().catch(() => null)) as { message?: string } | null;
    if (!res?.ok) {
      showToast(data?.message ?? "Could not change the password. Try again.");
      return;
    }
    setPw({ current: "", next: "", again: "" });
    showToast(hasPassword ? "Password changed." : "Password set. Sign in with it next time.");
    setHasPassword(true);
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
              <Mail size={18} /> Emails
              <InfoTip label="About your emails">
                Up to 3 emails. You can sign in with any of them, or with your phone number. The first one is your primary email: password resets and
                billing emails go there. To make another one primary, move it to the top.
              </InfoTip>
            </h3>
            <div className="mt-5 space-y-2.5">
              {emails.map((e, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <input
                      type="email"
                      data-testid={i === 0 ? "account-login-email" : `account-email-${i}`}
                      aria-label={i === 0 ? "Primary email" : `Email ${i + 1}`}
                      value={e}
                      onChange={(ev) => setEmails((list) => list.map((x, j) => (j === i ? ev.target.value : x)))}
                      placeholder={i === 0 ? "Primary email" : "Another email"}
                      className={`${input} ${i === 0 ? "pr-20" : ""}`}
                    />
                    {i === 0 && <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-soft px-2 py-0.5 text-[11px] font-bold text-ink-2">Primary</span>}
                  </div>
                  {i > 0 && (
                    <>
                      <button
                        type="button"
                        title="Make this the primary email"
                        aria-label={`Make email ${i + 1} the primary email`}
                        onClick={() => setEmails((list) => [list[i], ...list.filter((_, j) => j !== i)])}
                        className="rounded-lg border border-line p-2 text-muted hover:bg-soft hover:text-ink"
                        data-testid={`account-email-primary-${i}`}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        title="Remove this email"
                        aria-label={`Remove email ${i + 1}`}
                        onClick={() => confirmThen(`Remove ${emails[i] || "this email"}? It is gone once you save.`, "Remove", () => setEmails((list) => list.filter((_, j) => j !== i)))}
                        className="rounded-lg border border-line p-2 text-muted hover:bg-soft hover:text-red-600"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              ))}
              {emails.length < 3 && (
                <button type="button" onClick={() => setEmails((list) => [...list, ""])} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline" data-testid="account-email-add">
                  <Plus size={15} /> Add another email
                </button>
              )}
              {emailsDirty && hasPassword && (
                <PasswordInput autoComplete="current-password" aria-label="Your password" placeholder="Your password, to save" value={emailPw} onChange={(ev) => setEmailPw(ev.target.value)} className={input} />
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                data-testid="account-email-save"
                disabled={emailBusy || !emailsDirty || cleanEmails.length === 0 || (hasPassword && !emailPw)}
                onClick={() => void saveEmails()}
                className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40"
              >
                {emailBusy ? "Saving…" : "Save emails"}
              </button>
            </div>
          </article>
        )}

        {ownLogin && (
          <article className={card} data-testid="account-password">
            <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
              <KeyRound size={18} /> {hasPassword ? "Change password" : "Set a password"}
            </h3>
            <div className="mt-5 space-y-3">
              {hasPassword && (
                <PasswordInput autoComplete="current-password" aria-label="Current password" placeholder="Current password" value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} className={input} />
              )}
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
                disabled={pwBusy || (hasPassword && !pw.current) || pw.next.length < 8 || pw.next !== pw.again}
                onClick={() => void savePassword()}
                className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40"
              >
                {pwBusy ? "Saving…" : hasPassword ? "Change password" : "Set password"}
              </button>
            </div>
          </article>
        )}
      </div>
      <button
        type="button"
        data-testid="account-sign-out"
        onClick={() => void signOutAndLeave()}
        className="mt-6 inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-red-600 hover:bg-soft"
      >
        <LogOut size={16} /> Log out
      </button>
    </section>
  );
}
