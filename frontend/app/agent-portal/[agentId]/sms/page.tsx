"use client";

import { use, useCallback, useEffect, useState } from "react";
import { Send, Pencil } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { getScopedUsers } from "@/components/agent-portal/realData";
import { SMS_MAX, useSmsLog, validatePhone, type SmsTemplate } from "@/components/agent-portal/inbox";
import { agentStock } from "@/components/dashboard/agents/agentLedger";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";

function when(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

type Sent = { id: string; to: string; text: string; status: "sent" | "failed" | "skipped"; detail: string; createdAt: string };
const STATUS: Record<Sent["status"], string> = { sent: "Sent", failed: "Not delivered", skipped: "Not sent" };

function SmsBody({ agent }: { agent: AgentProfile }) {
  const { routers, users, vouchers, voucherBatches, showToast } = useDashboard();
  const { templatesFor, saveTemplates } = useSmsLog();
  const [sent, setSent] = useState<Sent[]>([]);
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  // Texts go out through the business's SMS gateway; the server keeps the history.
  const smsUrl = `/api/sms/agent?agentId=${encodeURIComponent(agent.id)}`;
  const load = useCallback(async () => {
    const r = await fetch(smsUrl, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setSent(((await r.json()) as { messages: Sent[] }).messages ?? []);
  }, [smsUrl]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SmsTemplate | null>(null);

  const canSend = agent.permissions["sms.send"] === "Allowed";
  const showCodes = useShowVoucherCodes();
  const showCode = (code: string) => (showCodes ? code : maskCode(code));
  const canEditTemplates = agent.permissions["sms.editTemplates"] === "Allowed";
  const templates = templatesFor(agent.id);

  // History: messages typed here, plus voucher codes this agent's customers
  // were sent by SMS (from real voucher records).
  const viaVouchers = agentStock(agent.id, vouchers, voucherBatches).held
    .filter((v) => v.delivery === "SMS" && v.redeemerPhone)
    .map((v) => ({ id: `v-${v.code}`, to: v.redeemerPhone as string, text: `Voucher code ${showCode(v.code)} sent.`, atMs: v.usedAtMs ?? v.generatedAtMs, label: "Voucher delivery", detail: "" }));
  const history = [
    ...sent.map((m) => ({ id: m.id, to: m.to, text: m.text, atMs: Date.parse(m.createdAt), label: STATUS[m.status], detail: m.status === "sent" ? "" : m.detail })),
    ...viaVouchers,
  ].sort((a, b) => b.atMs - a.atMs);

  async function send() {
    const phoneError = validatePhone(to);
    if (phoneError) return setError(phoneError);
    if (!text.trim()) return setError("Type a message first.");
    if (text.length > SMS_MAX) return setError(`Keep it to ${SMS_MAX} characters.`);
    setBusy(true);
    const r = await fetch(smsUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: to.trim(), message: text.trim() }) }).catch(() => null);
    const out = ((await r?.json().catch(() => null)) ?? {}) as { ok?: boolean; detail?: string; message?: string };
    setBusy(false);
    void load();
    if (!r || (!r.ok && r.status !== 502)) return setError(out.message ?? "Could not send. Check your connection.");
    if (!out.ok) return setError(out.detail ?? "The text was not delivered.");
    showToast(`SMS sent to ${to.trim()}.`);
    setTo("");
    setText("");
    setError(null);
  }

  return (
    <section>
      <div className="mb-5">
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                  SMS
        </h1>
        <p className="mt-2 text-sm text-muted md:text-base">Text your customers. Messages go out from your business&apos;s SMS sender.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {canSend && (
          <article className="rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] p-5">
            <h2 className="mb-3 text-sm font-bold text-ink">Send an SMS</h2>
            <input data-testid="sms-to" list="sms-customers" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Customer phone number" className="mb-2 h-10 w-full rounded-lg border border-line-strong px-3 text-sm outline-none focus:border-focus" />
            <datalist id="sms-customers">
              {getScopedUsers(users, routers, agent.routerIp).slice(0, 30).map((u) => <option key={u.phone} value={u.phone} />)}
            </datalist>
            {/* Templates: click one to fill the message; Edit changes their wording (one place, not a second card). */}
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {templates.map((t) => (
                <button key={t.id} type="button" data-testid="sms-template" onClick={() => setText(t.text)} className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:bg-soft-2">
                  {t.name}
                </button>
              ))}
              {canEditTemplates && (
                <button type="button" data-testid="edit-templates" onClick={() => { setEditOpen((o) => !o); setEditing(null); }} className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-ink">
                  <Pencil size={12} /> {editOpen ? "Done" : "Edit templates"}
                </button>
              )}
            </div>
            {editOpen && canEditTemplates && (
              <div data-testid="template-editor" className="mb-3 space-y-2 rounded-xl bg-soft-2 p-3">
                {templates.map((t) =>
                  editing?.id === t.id ? (
                    <div key={t.id}>
                      <p className="mb-1 text-xs font-bold text-ink">{t.name}</p>
                      <textarea data-testid="template-text" value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} rows={3} className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm outline-none focus:border-focus" />
                      <div className="mt-1 flex gap-2">
                        <button type="button" data-testid="template-save" disabled={!editing.text.trim() || editing.text.length > SMS_MAX} onClick={() => { saveTemplates(agent.id, templates.map((x) => (x.id === editing.id ? editing : x))); setEditing(null); }} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary disabled:opacity-50">Save</button>
                        <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-ink-2">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button key={t.id} type="button" data-testid="edit-template" onClick={() => setEditing(t)} className="block w-full rounded-lg bg-surface px-3 py-2 text-left hover:bg-soft">
                      <span className="flex items-center justify-between text-xs font-bold text-ink">{t.name}<Pencil size={12} className="text-faint" /></span>
                      <span className="mt-0.5 block text-xs text-muted">{t.text}</span>
                    </button>
                  ),
                )}
              </div>
            )}
            <textarea data-testid="sms-text" value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Type your message..." className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm outline-none focus:border-focus" />
            <div className="mt-1 flex items-center justify-between text-xs">
              <span data-testid="sms-count" className={text.length > SMS_MAX ? "font-semibold text-red-600" : "text-faint"}>{text.length}/{SMS_MAX}</span>
              {error && <span data-testid="sms-error" className="font-semibold text-red-600">{error}</span>}
            </div>
            <button type="button" data-testid="sms-send" disabled={busy} onClick={() => void send()} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60"><Send size={14} /> {busy ? "Sending…" : "Send"}</button>
          </article>
        )}

        <article className="rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] p-5">
          <h2 className="mb-3 text-sm font-bold text-ink">History</h2>
          <div data-testid="sms-history" className="max-h-[28rem] space-y-2 overflow-y-auto">
            {history.map((r) => (
              <div key={r.id} className="rounded-lg bg-soft-2 px-3 py-2 text-sm">
                <p className="flex justify-between text-xs text-muted"><span className="font-semibold text-ink">{r.to}</span><span>{when(r.atMs)}</span></p>
                <p className="text-ink-2">{r.text}</p>
                <p className="text-[10px] font-semibold uppercase text-faint">{r.label}</p>
                {r.detail && <p className="text-[11px] text-muted">{r.detail}</p>}
              </div>
            ))}
            {history.length === 0 && <p className="py-6 text-center text-sm text-faint">No messages yet.</p>}
          </div>
        </article>

      </div>
      {!canSend && <p className="mt-3 text-xs text-faint">You can see your SMS history but not send messages.</p>}
    </section>
  );
}

export default function AgentSmsPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage agentId={agentId} permissionKey="sms.view" featureLabel="SMS" render={(agent) => <SmsBody agent={agent} />} />
  );
}
