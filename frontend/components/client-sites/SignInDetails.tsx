"use client";

// The link, username and default password of a client, for the installer to pass on. They stop showing
// (and working) as soon as the client changes the password.

import { useEffect, useState, type FormEvent } from "react";
import { Copy, MessageCircle, RefreshCw } from "lucide-react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { waNumber } from "@/components/support/TeamCards";

type Details = { link: string; phone: string; email: string; password: string };
const field = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus";
const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition disabled:opacity-50";

export function SignInDetails({ id, clientName, businessName, onGone }: { id: string; clientName: string; businessName: string; onGone: (message: string) => void }) {
  const [d, setD] = useState<Details | null>(null);
  const [form, setForm] = useState<{ email: string; password: string } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/installer/clients/${encodeURIComponent(id)}/login`;

  async function call(init?: RequestInit) {
    setBusy(true);
    setNote("");
    try {
      const r = await fetch(url, { cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
      const body = await r.json().catch(() => ({}));
      if (r.ok) {
        setD({ ...body, link: `${window.location.origin}/login` });
        return true;
      }
      if (r.status === 409 && !init) onGone(body.message ?? "");
      else setNote(body.message ?? "That did not work.");
    } catch {
      setNote("Could not reach the server.");
    } finally {
      setBusy(false);
    }
    return false;
  }
  useEffect(() => {
    const first = setTimeout(() => void call(), 0);
    return () => clearTimeout(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!d) return <p className="w-full rounded-xl bg-soft p-4 text-sm text-muted">{note || "Loading…"}</p>;
  const username = [d.phone, d.email].filter(Boolean).join(" or ");
  const text = `Hello ${clientName.split(" ")[0]}, your WiFi business "${businessName}" is ready.\nSign in: ${d.link}\nUsername: ${username}\nPassword: ${d.password}\nPlease change the password after you sign in.`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNote("Copied.");
    } catch {
      setNote("Could not copy. Select the details and copy them.");
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form || !d) return;
    const change = { ...(form.email.trim().toLowerCase() !== d.email ? { email: form.email } : {}), ...(form.password.trim() ? { password: form.password } : {}) };
    if (!Object.keys(change).length) return setForm(null);
    if (await call({ method: "PUT", body: JSON.stringify(change) })) {
      setForm(null);
      setNote("Saved. Send the new details to the client.");
    }
  }
  async function fresh() {
    if (!(await askConfirm("Make a new default password? The one you gave the client stops working.", "Make a new one", { calm: true }))) return;
    if (await call({ method: "PUT", body: JSON.stringify({ password: "" }) })) setNote("New password made. Send it to the client.");
  }

  return (
    <div className="w-full rounded-xl bg-soft p-4 text-sm" data-testid="sign-in-details">
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {[["Link", d.link], ["Username", username], ["Default password", d.password || "None yet: press New password"]].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="select-all break-all font-semibold text-ink" data-testid={`sign-in-${k.split(" ").pop()!.toLowerCase()}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {form ? (
        <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[200px] flex-1 text-xs font-semibold text-ink-2">Client&apos;s email (optional)
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${field} mt-1`} data-testid="default-email" />
          </label>
          <label className="min-w-[200px] flex-1 text-xs font-semibold text-ink-2">New default password
            <input type="text" autoComplete="off" minLength={8} placeholder="Leave empty to keep it" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={`${field} mt-1`} data-testid="default-password" />
          </label>
          <button type="submit" disabled={busy} className={`${btn} bg-primary text-on-primary`} data-testid="default-save">Save</button>
          <button type="button" onClick={() => setForm(null)} className={`${btn} border border-line text-ink-2`}>Cancel</button>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!d.password} onClick={() => void copy()} className={`${btn} bg-primary text-on-primary`} data-testid="sign-in-copy"><Copy size={13} /> Copy</button>
          {d.phone && d.password && (
            <a href={`https://wa.me/${waNumber(d.phone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={`${btn} border border-line text-ink-2`}><MessageCircle size={13} /> WhatsApp</a>
          )}
          <button type="button" disabled={busy} onClick={() => void fresh()} className={`${btn} border border-line text-ink-2`} data-testid="sign-in-new"><RefreshCw size={13} /> New password</button>
          <button type="button" disabled={busy} onClick={() => setForm({ email: d.email, password: "" })} className={`${btn} border border-line text-ink-2`} data-testid="sign-in-edit">Type my own</button>
        </div>
      )}
      <p className="mt-3 text-xs text-muted" role="status">{note || "These work until the client changes the password. After that you can only ask for access."}</p>
    </div>
  );
}
