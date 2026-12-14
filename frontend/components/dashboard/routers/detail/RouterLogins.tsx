"use client";

// The router's own logins (WinBox / WebFig / SSH) from the site:
//  - AdminPasswordReminder: once the router is set up, a reminder to set the admin password, shown
//    only while HotspotPro has no record of it being set (or until "I already set it").
//  - RouterLoginsCard: the logins the router reports at check-in; add one, change a password or the
//    access level, or remove one. HotspotPro's own "hotspotpro" login is never shown as editable.
// Every change is sent to the router and applied on its next check-in; passwords are not kept.

import { useState } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { KeyRound, Plus, ShieldAlert, Trash2, UserCog, X } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";

const GROUPS = [
  { value: "full", label: "Full (can change everything)" },
  { value: "write", label: "Write (can change settings, not logins)" },
  { value: "read", label: "Read only" },
];
const NAME = /^[A-Za-z0-9._@-]{1,32}$/;
const SAFE = /^[^"\\$`;{}\s]{8,64}$/;

function passwordProblem(p: string) {
  if (p.length < 8) return "At least 8 characters.";
  if (!SAFE.test(p)) return "No spaces, quotes, $, ;, braces or backslashes.";
  return "";
}

async function sendUserChange(ip: string, change: { op: "add" | "password" | "group" | "remove"; name: string; password?: string; group?: string }) {
  const response = await fetch("/api/routers/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ip, action: "router-user", ...change }),
  }).catch(() => null);
  if (!response) return { ok: false, message: "Could not reach the server." };
  const data = (await response.json().catch(() => ({}))) as { message?: string };
  return { ok: response.ok, message: data.message ?? "" };
}

/** A small pop-up to set (or change) one login's password, with Cancel. */
function PasswordDialog({ router, name, title, onDone, onCancel }: { router: RouterInfo; name: string; title: string; onDone: () => void; onCancel: () => void }) {
  const { showToast } = useDashboard();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const problem = password ? passwordProblem(password) : "";

  async function save() {
    if (problem || !password) return setError(problem || "Type a password.");
    if (password !== again) return setError("The two passwords are not the same.");
    setBusy(true);
    const result = await sendUserChange(router.ip, { op: "password", name, password });
    setBusy(false);
    if (!result.ok) return setError(result.message || "Could not send it to the router.");
    showToast(`New password for ${name} sent. The router applies it on its next check-in.`);
    onDone();
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div data-testid="router-password-dialog" className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <p className="flex items-center gap-2 text-base font-bold text-ink">
            <KeyRound size={17} /> {title}
          </p>
          <button type="button" aria-label="Close" onClick={onCancel} className="rounded p-1 text-faint hover:bg-soft">
            <X size={15} />
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">
          Login <b>{name}</b> on {router.name.split(" (")[0]} (WinBox, WebFig, SSH). Keep it somewhere safe: HotspotPro does not store it.
        </p>
        <div className="mt-3 space-y-2">
          <PasswordInput data-testid="router-password-1" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password" className="w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm outline-none focus:border-focus" />
          <PasswordInput data-testid="router-password-2" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="Type it again" className="w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm outline-none focus:border-focus" />
          {(error || problem) && <p className="text-xs font-semibold text-[#b91c1c]">{error || problem}</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2">
            Cancel
          </button>
          <button type="button" data-testid="router-password-save" disabled={busy} onClick={save} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
            {busy ? "Sending…" : "Set password"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Shown on the router page until the admin password is set (or the owner says it already is). */
export function AdminPasswordReminder({ router }: { router: RouterInfo }) {
  const { updateRouterDetails } = useDashboard();
  const [open, setOpen] = useState(false);
  // X hides the reminder for this browser session only; it comes back next time until a password is set.
  const hideKey = `hp-admin-pw-hidden:${router.ip}`;
  const [hidden, setHidden] = useState(() => typeof window !== "undefined" && window.sessionStorage.getItem(hideKey) === "1");
  const setUp = router.provisioningStatus === "Provisioned";
  if (!setUp || hidden || router.adminPasswordSetAt || router.adminPasswordDismissed) return null;
  return (
    <>
      <div data-testid="admin-password-reminder" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fcd34d] bg-[#fffbeb] px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm text-[#78350f]">
          <ShieldAlert size={16} className="shrink-0 text-[#b45309]" />
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <b>Set a password for this router&apos;s admin login.</b>
            <InfoTip label="Why?">Without one, anyone on the network can open the router in WinBox and change it.</InfoTip>
          </span>
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="admin-password-dismiss"
            onClick={() => updateRouterDetails(router.ip, { adminPasswordDismissed: true })}
            className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink-2"
          >
            I already set it
          </button>
          <button type="button" data-testid="admin-password-set" onClick={() => setOpen(true)} className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-on-primary">
            Set password
          </button>
          <button
            type="button"
            data-testid="admin-password-close"
            aria-label="Close"
            title="Not now"
            onClick={() => {
              window.sessionStorage.setItem(hideKey, "1");
              setHidden(true);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#78350f] hover:bg-[#fef3c7]"
          >
            <X size={16} />
          </button>
        </div>
      </div>
      {open && (
        <PasswordDialog
          router={router}
          name="admin"
          title="Set the admin password"
          onCancel={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            updateRouterDetails(router.ip, { adminPasswordSetAt: new Date().toISOString() });
          }}
        />
      )}
    </>
  );
}

/** The router's logins, with add / change password / access level / remove. */
export function RouterLoginsCard({ router }: { router: RouterInfo }) {
  const { showToast } = useDashboard();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [group, setGroup] = useState("read");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const users = (router.routerUsers ?? []).filter((u) => u.name.toLowerCase() !== "hotspotpro");

  async function add() {
    if (!NAME.test(name)) return setError("Letters, numbers, dot, dash, underscore or @ (up to 32).");
    if (name.toLowerCase() === "hotspotpro") return setError("That name is HotspotPro's own login.");
    const p = passwordProblem(password);
    if (p) return setError(p);
    setBusy(true);
    const result = await sendUserChange(router.ip, { op: "add", name, password, group });
    setBusy(false);
    if (!result.ok) return setError(result.message || "Could not send it to the router.");
    showToast(`Login ${name} sent. It appears here after the router's next check-in.`);
    setAdding(false);
    setName("");
    setPassword("");
    setGroup("read");
    setError("");
  }

  async function changeGroup(user: string, next: string) {
    const result = await sendUserChange(router.ip, { op: "group", name: user, group: next });
    showToast(result.ok ? `${user} will be ${next} after the next check-in.` : result.message || "Could not send it.");
  }

  async function remove(user: string) {
    const result = await sendUserChange(router.ip, { op: "remove", name: user });
    showToast(result.ok ? `${user} is removed on the router's next check-in.` : result.message || "Could not send it.");
    setRemoving(null);
  }

  return (
    <section data-testid="router-logins" className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <UserCog size={17} /> Router logins (WinBox / WebFig)
          </h3>
          <p className="mt-1 text-sm text-muted">Who can sign in to the router itself. Changes reach the router on its next check-in.</p>
        </div>
        {!adding && (
          <button type="button" data-testid="router-login-add" onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-on-primary">
            <Plus size={14} /> Add login
          </button>
        )}
      </div>

      {users.length === 0 ? (
        <p className="mt-4 text-sm text-faint">The router has not reported its logins yet. They appear after its next check-in.</p>
      ) : (
        <div className="mt-4 divide-y divide-line-soft rounded-xl border border-line-soft">
          {users.map((u) => (
            <div key={u.name} data-testid={`router-login-${u.name}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <p className="text-sm font-bold text-ink">{u.name}</p>
              <div className="flex flex-wrap items-center gap-2">
                <select value={u.group} onChange={(e) => void changeGroup(u.name, e.target.value)} className="rounded-lg border border-line-strong px-2 py-1 text-xs">
                  {GROUPS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                  {!GROUPS.some((g) => g.value === u.group) && <option value={u.group}>{u.group}</option>}
                </select>
                <button type="button" onClick={() => setPasswordFor(u.name)} className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-2.5 py-1 text-xs font-semibold text-ink hover:bg-soft-2">
                  <KeyRound size={12} /> Change password
                </button>
                {removing === u.name ? (
                  <span className="inline-flex items-center gap-1 text-xs">
                    <button type="button" onClick={() => void remove(u.name)} className="rounded-lg bg-[#b91c1c] px-2.5 py-1 font-bold text-white">
                      Remove
                    </button>
                    <button type="button" onClick={() => setRemoving(null)} className="rounded-lg border border-line-strong px-2.5 py-1 font-semibold text-ink-2">
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button type="button" aria-label={`Remove ${u.name}`} onClick={() => setRemoving(u.name)} className="rounded-lg p-1.5 text-[#b91c1c] hover:bg-[#fef2f2]">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <div className="mt-4 rounded-xl bg-soft-2 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <input data-testid="router-login-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Login name, e.g. manager" className="rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm" />
            <PasswordInput data-testid="router-login-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (8+ characters)" className="rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm" />
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm">
              {GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          {error && <p className="mt-2 text-xs font-semibold text-[#b91c1c]">{error}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError("");
                setName("");
                setPassword("");
              }}
              className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2"
            >
              Cancel
            </button>
            <button type="button" data-testid="router-login-save" disabled={busy} onClick={add} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
              {busy ? "Sending…" : "Add login"}
            </button>
          </div>
        </div>
      )}

      <p className="mt-3 text-xs text-faint">HotspotPro&apos;s own login (hotspotpro) is hidden here so it cannot be changed by mistake. Passwords are sent to the router and not kept.</p>

      {passwordFor && (
        <PasswordDialog router={router} name={passwordFor} title={`Change password for ${passwordFor}`} onCancel={() => setPasswordFor(null)} onDone={() => setPasswordFor(null)} />
      )}
    </section>
  );
}
