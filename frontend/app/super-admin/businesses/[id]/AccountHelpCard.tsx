"use client";

// Super admin: help a business owner with their sign-in details. The owner always chooses their own
// password. Two ways:
//  - change their email for them; a "choose your password" link goes to the new email
//  - make a link for them to change their password, email or both, sent by email and/or WhatsApp
import { useState } from "react";
import { Copy, Mail, MessageCircle } from "lucide-react";

import { Card, api, inputClass, primaryButton, quietButton, type Owner } from "../../ui";

type Result = { link: string; emailed: boolean; sentTo?: string | null; email?: string; whatsappUrl: string | null };

export function AccountHelpCard({ tenantId, owner, onDone }: { tenantId: string; owner: Owner; onDone: () => void }) {
  const [mode, setMode] = useState<"link" | "email">("link");
  const [allow, setAllow] = useState<"password" | "email" | "both">("both");
  const [byEmail, setByEmail] = useState(true);
  const [toEmail, setToEmail] = useState(owner?.email ?? "");
  const [byWhatsapp, setByWhatsapp] = useState(!!(owner?.whatsapp || owner?.phone));
  const [whatsapp, setWhatsapp] = useState(owner?.whatsapp || owner?.phone || "");
  const [newEmail, setNewEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);

  if (!owner) return null;

  async function go() {
    setBusy(true);
    setError("");
    setResult(null);
    setCopied(false);
    try {
      const body =
        mode === "email"
          ? { action: "change-email", email: newEmail.trim() }
          : { action: "send-link", allow, email: byEmail ? toEmail.trim() : "", whatsapp: byWhatsapp ? whatsapp.trim() : "" };
      const r = (await api(`/api/super/tenants/${tenantId}/account`, { method: "POST", body: JSON.stringify(body) })) as Result;
      setResult(r);
      if (r.whatsappUrl) window.open(r.whatsappUrl, "_blank", "noopener,noreferrer");
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tab = (id: "link" | "email", label: string) => (
    <button type="button" onClick={() => { setMode(id); setResult(null); setError(""); }} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${mode === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
      {label}
    </button>
  );

  return (
    <Card title="Sign-in help" subtitle="When the owner cannot change their email or password themselves. They always choose their own password.">
      <div className="space-y-4 p-5" data-testid="account-help">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2">
            Signs in with <strong className="text-ink">{owner.email || "no email"}</strong>
            {owner.phone ? <> or <strong className="text-ink">{owner.phone}</strong></> : null}
          </p>
          <div className="flex gap-1 rounded-lg bg-soft p-1">
            {tab("link", "Send them a link")}
            {tab("email", "Change email for them")}
          </div>
        </div>

        {mode === "link" ? (
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-sm font-semibold text-ink">They can change</p>
              <div className="flex flex-wrap gap-2">
                {([["both", "Email and password"], ["password", "Password only"], ["email", "Email only"]] as const).map(([id, label]) => (
                  <label key={id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${allow === id ? "border-primary bg-soft font-semibold text-ink" : "border-line text-ink-2"}`}>
                    <input type="radio" name="allow" checked={allow === id} onChange={() => setAllow(id)} className="accent-focus" />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Send the link by</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={byEmail} onChange={(e) => setByEmail(e.target.checked)} className="accent-focus" />
                <Mail size={14} className="text-muted" /> Email to
                <input value={toEmail} onChange={(e) => setToEmail(e.target.value)} disabled={!byEmail} placeholder="their old email or any email" className={`${inputClass} max-w-xs`} data-testid="help-to-email" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={byWhatsapp} onChange={(e) => setByWhatsapp(e.target.checked)} className="accent-focus" />
                <MessageCircle size={14} className="text-muted" /> WhatsApp to
                <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} disabled={!byWhatsapp} placeholder="e.g. 024 123 4567" className={`${inputClass} max-w-xs`} data-testid="help-whatsapp" />
              </label>
              <p className="text-xs text-faint">WhatsApp opens with the message ready; you press send. The link works once, for 3 days.</p>
            </div>
            <button type="button" disabled={busy || (!byEmail && !byWhatsapp) || (byEmail && !toEmail.trim()) || (byWhatsapp && !whatsapp.trim())} onClick={go} className={primaryButton} data-testid="help-send-link">
              {busy ? "Making the link…" : "Make and send the link"}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-ink">New email</span>
              <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="e.g. owner@newmail.com" className={`${inputClass} max-w-sm`} data-testid="help-new-email" />
            </label>
            <p className="text-xs text-faint">Their sign-in email changes now. A link to choose their own password goes to the new email (and opens WhatsApp if they have a number). Their current password stops working only when they set a new one.</p>
            <button type="button" disabled={busy || !newEmail.trim()} onClick={go} className={primaryButton} data-testid="help-change-email">
              {busy ? "Changing…" : "Change email and send password link"}
            </button>
          </div>
        )}

        {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
        {result && (
          <div className="space-y-2 rounded-xl border border-line bg-soft p-3 text-sm" data-testid="help-result">
            {result.email && <p>Sign-in email is now <strong>{result.email}</strong>.</p>}
            <p>
              {result.emailed ? `Link emailed${result.sentTo ? ` to ${result.sentTo}` : result.email ? ` to ${result.email}` : ""}.` : (mode === "email" || byEmail) ? "The email could not be sent (email is not set up on the server). Copy the link or use WhatsApp." : "Link ready."}
              {result.whatsappUrl && " WhatsApp opened with the message."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full truncate rounded bg-surface px-2 py-1 text-xs text-muted">{result.link}</code>
              <button type="button" className={quietButton} onClick={() => { void navigator.clipboard.writeText(result.link); setCopied(true); }}>
                <span className="inline-flex items-center gap-1.5"><Copy size={13} /> {copied ? "Copied" : "Copy link"}</span>
              </button>
              {result.whatsappUrl && (
                <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer" className={quietButton}>
                  <span className="inline-flex items-center gap-1.5"><MessageCircle size={13} /> Open WhatsApp again</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
