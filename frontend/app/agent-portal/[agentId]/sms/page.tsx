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
  return new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

type Sent = { id: string; to: string; text: string; status: "sent" | "failed" | "skipped"; detail: string; createdAt: string };
const STATUS: Record<Sent["status"], string> = { sent: "Sent", failed: "Not delivered", skipped: "Not sent" };

function SmsBody({ agent }: { agent: AgentProfile }) {
  const { routers: physicalRouters, cloudGateways, users, vouchers, voucherBatches, showToast } = useDashboard();
  // An agent can sell on a router or on a virtual gateway.
  const routers = [...physicalRouters, ...cloudGateways];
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

  const input = "h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus";
  return (
    <section data-testid="agent-sms">
      <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">SMS</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Text a customer. It goes out from your business&apos;s SMS sender.</p>

      {/* One simple box: number, message, Send. Templates fill the message. */}
      {canSend ? (
        <div className="mb-6 rounded-2xl border border-line bg-surface p-4">
          <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)_auto] md:items-start">
            <input data-testid="sms-to" list="sms-customers" inputMode="tel" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Phone number" className={input} />
            <datalist id="sms-customers">
              {getScopedUsers(users, routers, agent.routerIp).slice(0, 30).map((u) => <option key={u.phone} value={u.phone} />)}
            </datalist>
            <div>
              <textarea data-testid="sms-text" value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Message" className="min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm outline-none focus:border-focus" />
              <div className="mt-1 flex items-center justify-between text-xs">
                <span data-testid="sms-count" className={text.length > SMS_MAX ? "font-semibold text-red-600" : "text-faint"}>{text.length}/{SMS_MAX}</span>
                {error && <span data-testid="sms-error" className="font-semibold text-red-600">{error}</span>}
              </div>
            </div>
            <button type="button" data-testid="sms-send" disabled={busy} onClick={() => void send()} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">
              <Send size={15} /> {busy ? "Sending…" : "Send"}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted">Quick text:</span>
            {templates.map((t) => (
              <button key={t.id} type="button" data-testid="sms-template" onClick={() => setText(t.text)} className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:bg-soft">
                {t.name}
              </button>
            ))}
            {canEditTemplates && (
              <button type="button" data-testid="edit-templates" onClick={() => { setEditOpen((o) => !o); setEditing(null); }} className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-ink">
                <Pencil size={12} /> {editOpen ? "Done" : "Edit quick texts"}
              </button>
            )}
          </div>
          {editOpen && canEditTemplates && (
            <div data-testid="template-editor" className="mt-3 grid gap-2 md:grid-cols-3">
              {templates.map((t) =>
                editing?.id === t.id ? (
                  <div key={t.id} className="rounded-xl bg-soft p-3">
                    <p className="mb-1 text-xs font-bold text-ink">{t.name}</p>
                    <textarea data-testid="template-text" value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} rows={3} className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm outline-none focus:border-focus" />
                    <div className="mt-1 flex gap-2">
                      <button type="button" data-testid="template-save" disabled={!editing.text.trim() || editing.text.length > SMS_MAX} onClick={() => { saveTemplates(agent.id, templates.map((x) => (x.id === editing.id ? editing : x))); setEditing(null); }} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary disabled:opacity-50">Save</button>
                      <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-ink-2">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button key={t.id} type="button" data-testid="edit-template" onClick={() => setEditing(t)} className="rounded-xl bg-soft px-3 py-2 text-left hover:bg-soft-2">
                    <span className="flex items-center justify-between text-xs font-bold text-ink">{t.name}<Pencil size={12} className="text-faint" /></span>
                    <span className="mt-0.5 block text-xs text-muted">{t.text}</span>
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="mb-6 text-sm text-muted">You can see the texts sent, but not send. Ask your admin.</p>
      )}

      {/* Sent texts as a plain list. */}
      <h2 className="mb-2 text-sm font-bold text-ink">Sent</h2>
      <div data-testid="sms-history" className="overflow-hidden rounded-2xl border border-line bg-surface">
        {history.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-faint">No texts yet.</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {history.slice(0, 100).map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
                <span className="w-32 shrink-0 font-semibold text-ink">{r.to}</span>
                <span className="min-w-0 flex-1 text-ink-2">{r.text}{r.detail && <span className="block text-xs text-muted">{r.detail}</span>}</span>
                <span className="text-xs font-semibold text-muted">{r.label}</span>
                <span className="w-28 text-right text-xs text-faint">{when(r.atMs)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function AgentSmsPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage agentId={agentId} permissionKey="sms.view" featureLabel="SMS" render={(agent) => <SmsBody agent={agent} />} />
  );
}
