"use client";

// Client Sites: the WiFi businesses this account built for clients.
//  - New client site: a business that belongs to the client, built here first.
//  - Hand over: the builder gets a link, username and default password to pass on, until the client changes it.
//  - Afterwards it is locked for the person who built it. "Ask for access" sends the client a code: they
//    pass it on (typed here) or press Confirm in their dashboard, and it opens for a day.

import { forgetTabView } from "@/lib/tabView";
import { InstallerRequest } from "@/components/client-sites/InstallerRequest";
import { SignInDetails } from "@/components/client-sites/SignInDetails";
import { HAND_OVER_LABEL, handOverWarning } from "@/components/client-sites/handOverWarning";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Building2, KeyRound, ListChecks, Plus, Send, Lock, Unlock, ExternalLink, RefreshCw, Unlink } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { purgeLocalCache } from "@/components/dashboard/context/localCache";
import { TowerLoading } from "@/components/TowerLoader";

type Client = {
  id: string;
  businessName: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  createdAt: string;
  status: string;
  handover: "setup" | "done";
  handedOverAt: string | null;
  clientSignedIn: boolean;
  support: { mode: "view" | "edit"; untilMs: number | null } | null;
  /** Asked, and not answered yet: until when the code works. */
  codeUntil: number | null;
  /** Parts the client does not have. */
  off: string[];
  /** The client reads this out to HotspotPro. */
  clientId: string;
  /** The client ended the connection. */
  ended: "client" | "installer" | null;
};

/** What the installer may give. Configuration is not one of them: it is never the client's. */
const PARTS = [
  { key: "vouchers", label: "Vouchers" },
  { key: "packages", label: "Packages and prices" },
  { key: "customers", label: "Active users" },
  { key: "agents", label: "Agents" },
  { key: "money", label: "Revenue and reports" },
  { key: "network", label: "Routers, map and passwords" },
];
/** Like an agent's dashboard: sell vouchers and see who is online. */
const SIMPLE_OFF = ["packages", "agents", "money", "network"];

function PartsPicker({ off, onChange }: { off: string[]; onChange: (off: string[]) => void }) {
  const same = (list: string[]) => list.length === off.length && list.every((k) => off.includes(k));
  const pill = (on: boolean) => `rounded-lg border px-3 py-1.5 text-xs font-bold ${on ? "border-primary bg-primary text-on-primary" : "border-line text-ink-2 hover:bg-soft"}`;
  return (
    <fieldset data-testid="client-parts">
      <legend className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-2">
        What the client can use
        <InfoTip>Configuration (router setup, the login page, sites) always stays with you: they cannot add or set up a router. Their payments, subscription and support access always stay with them.</InfoTip>
      </legend>
      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" aria-pressed={same([])} onClick={() => onChange([])} className={pill(same([]))} data-testid="parts-full">Full business</button>
        <button type="button" aria-pressed={same(SIMPLE_OFF)} onClick={() => onChange(SIMPLE_OFF)} className={pill(same(SIMPLE_OFF))} data-testid="parts-simple">Simple, like an agent</button>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {PARTS.map((p) => (
          <label key={p.key} className="flex items-center gap-2">
            <input type="checkbox" data-testid={`part-${p.key}`} checked={!off.includes(p.key)} onChange={(e) => onChange(e.target.checked ? off.filter((k) => k !== p.key) : [...off, p.key])} /> {p.label}
          </label>
        ))}
        <span className="flex items-center gap-1.5 text-muted"><Lock size={13} /> No Configuration</span>
      </div>
    </fieldset>
  );
}
type Data = { installer: { id: string; name: string; phone: string; email: string }; clients: Client[] };

const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

function when(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function StatusBadge({ c }: { c: Client }) {
  let text = "";
  let tone = "bg-soft text-ink-2";
  if (c.handover === "setup") {
    text = "Setting up";
    tone = "bg-blue-100 text-blue-700";
  } else if (c.ended) {
    text = "The client ended the connection";
  } else if (c.support) {
    text = `Access open ${c.support.untilMs ? `until ${when(c.support.untilMs)}` : "until the client turns it off"} · ${c.support.mode === "view" ? "view only" : "can make changes"}`;
    tone = "bg-[#dcfce7] text-[#15803d]";
  } else if (!c.clientSignedIn) {
    text = "Handed over · default password not changed yet";
    tone = "bg-amber-100 text-amber-700";
  } else {
    text = c.codeUntil ? "Locked · waiting for the client's code" : "Locked";
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${tone}`} data-testid="client-status">
      {c.handover === "done" && (c.support ? <Unlock size={12} /> : <Lock size={12} />)}
      {text}
    </span>
  );
}

export function ClientSitesManager({ approved }: { /** Has installer access. Without it, New client site opens the request. */ approved: boolean }) {
  const params = useSearchParams(), handedName = params.get("handed");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(handedName ? `"${handedName}" was handed over. Give the owner the sign-in details below.` : "");
  /** The client whose sign-in details are open. */
  const [login, setLogin] = useState(params.get("client") ?? "");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ clientName: "", clientPhone: "", clientEmail: "", businessName: "", off: [] as string[] });
  /** What is typed as a client's code. */
  const [codes, setCodes] = useState<Record<string, string>>({});
  /** The client whose parts are open, and what is ticked there. */
  const [parts, setParts] = useState<{ id: string; off: string[] } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/installer/clients", { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(body.message ?? "Could not load your client sites.");
        return;
      }
      setData(body);
    } catch {
      setError("Could not reach the server. Try again in a moment.");
    }
  }, []);

  useEffect(() => {
    if (!approved) return;
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, approved]);

  async function call(key: string, url: string, init?: RequestInit) {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, ...init });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(body.message ?? "That did not work.");
        return null;
      }
      return body;
    } catch {
      setError("Could not reach the server.");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = await call("new", "/api/installer/clients", { body: JSON.stringify(form) });
    if (!body) return;
    setForm({ clientName: "", clientPhone: "", clientEmail: "", businessName: "", off: [] });
    setAdding(false);
    await load();
    await open(body.client);
  }

  async function open(c: Client) {
    const body = await call(`open:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/open`);
    if (!body) return;
    purgeLocalCache(); // never mix one client's data with another's cached copy
    forgetTabView();
    window.location.assign(body.redirect ?? "/dashboards");
  }

  async function handOver(c: Client) {
    if (!(await askConfirm(handOverWarning(c.businessName, c.clientName), HAND_OVER_LABEL))) return;
    const body = await call(`hand:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/dispatch`);
    if (!body) return;
    setNotice(`"${c.businessName}" was handed over. Give ${c.clientName} the sign-in details below.`);
    setLogin(c.id);
    await load();
  }

  async function leave(c: Client) {
    if (!(await askConfirm(`Stop working with "${c.businessName}"? It leaves your list and you can no longer ask for access. The business stays with ${c.clientName}. Only HotspotPro can bring it back.`, "Stop working with them"))) return;
    const body = await call(`leave:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}`, { method: "DELETE" });
    if (!body) return;
    setNotice(`You no longer work with "${c.businessName}".`);
    await load();
  }

  async function saveParts(c: Client) {
    if (!parts) return;
    const body = await call(`parts:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/permissions`, { method: "PUT", body: JSON.stringify({ off: parts.off }) });
    if (!body) return;
    setParts(null);
    setNotice(`Saved what ${c.clientName} can use.`);
    await load();
  }

  async function requestHelp(c: Client) {
    const body = await call(`req:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/request`);
    if (!body) return;
    setNotice(
      body.sent
        ? `Asked. ${c.clientName} got a code by text and in their dashboard. Type it here, or wait until they press Confirm.`
        : `Asked. The text could not be sent, so tell ${c.clientName} to open their dashboard: the code and a Confirm button are at the top.`,
    );
    await load();
  }

  async function enterCode(event: FormEvent, c: Client) {
    event.preventDefault();
    const body = await call(`code:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/confirm`, { body: JSON.stringify({ code: codes[c.id] ?? "" }) });
    if (body) {
      setCodes({ ...codes, [c.id]: "" });
      setNotice(`Right code. "${c.businessName}" is open for you for 24 hours.`);
    }
    await load();
  }

  const clients = data?.clients ?? [];
  const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition disabled:opacity-50";

  return (
    <section className="w-full max-w-4xl">
        <div className="mb-6">
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">My client sites</h2>
          <p className="text-sm text-muted md:text-base">
            Build a complete WiFi business for a client, hand it over, and work on it later only when they let you in.
          </p>
        </div>

        {notice && <p className="mb-4 rounded-xl bg-surface p-3 text-sm font-semibold text-[#15803d]" data-testid="installer-notice">{notice}</p>}
        {error && <p className="mb-4 rounded-xl bg-surface p-3 text-sm font-semibold text-[#b91c1c]" data-testid="installer-error">{error}</p>}
        <section className="mb-5 rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">New client site</h2>
              <p className="text-xs text-muted">
                Make a WiFi business that belongs to your client. You build it (sites, routers, packages, portal), then hand it over.
              </p>
            </div>
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className={`${btn} bg-primary text-on-primary`} data-testid="new-client">
                <Plus size={14} /> New client site
              </button>
            )}
          </div>
          {adding && !approved && <div className="mt-4"><InstallerRequest onClose={() => setAdding(false)} /></div>}
          {adding && approved && (
            <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="new-client-form">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Client&apos;s full name</span>
                <input required value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Client&apos;s phone (they sign in with it)</span>
                <input required type="tel" placeholder="024 123 4567" value={form.clientPhone} onChange={(e) => setForm({ ...form, clientPhone: e.target.value })} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Business name</span>
                <input required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-ink-2">Client&apos;s email (optional)</span>
                <input type="email" value={form.clientEmail} onChange={(e) => setForm({ ...form, clientEmail: e.target.value })} className={input} />
              </label>
              <div className="sm:col-span-2"><PartsPicker off={form.off} onChange={(off) => setForm({ ...form, off })} /></div>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" disabled={busy === "new"} className={`${btn} bg-primary text-on-primary`}>
                  {busy === "new" ? "Creating…" : "Create and start building"}
                </button>
                <button type="button" onClick={() => setAdding(false)} className={`${btn} border border-line text-ink-2`}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
            <h2 className="text-base font-bold">My clients{clients.length ? ` (${clients.length})` : ""}</h2>
            {approved && (
              <button type="button" onClick={() => void load()} className="text-muted hover:text-ink" aria-label="Refresh">
                <RefreshCw size={15} />
              </button>
            )}
          </div>
          {approved && !data ? (
            <TowerLoading className="py-8" />
          ) : clients.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-faint">No clients yet. Press New client site to build your first one.</p>
          ) : (
            <ul data-testid="installer-clients">
              {clients.map((c) => {
                const canOpen = c.handover === "setup" || !!c.support;
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-5 py-4 first:border-t-0">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-bold">
                        <Building2 size={15} className="shrink-0 text-muted" /> {c.businessName}
                      </p>
                      <p className="text-xs text-muted">
                        {c.clientName} · {c.clientPhone}
                        {c.clientEmail ? ` · ${c.clientEmail}` : ""} · ID {c.clientId}
                      </p>
                      <div className="mt-1.5">
                        <StatusBadge c={c} />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canOpen ? (
                        <button type="button" disabled={!!busy} onClick={() => open(c)} className={`${btn} bg-primary text-on-primary`} data-testid="open-client">
                          <ExternalLink size={13} /> {busy === `open:${c.id}` ? "Opening…" : c.handover === "setup" ? "Continue building" : "Open dashboard"}
                        </button>
                      ) : !c.ended && (
                        <button type="button" disabled={!!busy} onClick={() => requestHelp(c)} className={`${btn} border border-focus text-ink`} data-testid="request-help">
                          <Unlock size={13} /> {busy === `req:${c.id}` ? "Asking…" : c.codeUntil ? "Ask again" : "Ask for access"}
                        </button>
                      )}
                      {!c.ended && <button type="button" disabled={!!busy || !canOpen} title={canOpen ? undefined : "Ask for access first"} aria-expanded={parts?.id === c.id} onClick={() => setParts(parts?.id === c.id ? null : { id: c.id, off: c.off })} className={`${btn} border border-line text-ink-2`} data-testid="client-can-use">
                        <ListChecks size={13} /> What they can use
                      </button>}
                      {c.handover === "setup" && (
                        <button type="button" disabled={!!busy} onClick={() => handOver(c)} className={`${btn} border border-focus text-ink`} data-testid="hand-over">
                          <Send size={13} /> Hand over to client
                        </button>
                      )}
                      {c.handover === "done" && (c.clientSignedIn || c.ended) && (
                        <button type="button" disabled={!!busy} onClick={() => void leave(c)} className={`${btn} border border-line text-ink-2`} data-testid="client-leave">
                          <Unlink size={13} /> {c.ended ? "Remove from list" : "Stop working with them"}
                        </button>
                      )}
                      {c.handover === "done" && !c.clientSignedIn && !c.ended && (
                        <button type="button" disabled={!!busy} aria-expanded={login === c.id} onClick={() => setLogin(login === c.id ? "" : c.id)} className={`${btn} border border-line text-ink-2`} data-testid="sign-in-open">
                          <KeyRound size={13} /> Sign-in details
                        </button>
                      )}
                    </div>
                    {login === c.id && c.handover === "done" && !c.clientSignedIn && (
                      <SignInDetails id={c.id} clientName={c.clientName} businessName={c.businessName} onGone={(message) => { setLogin(""); setNotice(message); void load(); }} />
                    )}
                    {!canOpen && c.codeUntil && (
                      <form onSubmit={(e) => void enterCode(e, c)} className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-soft p-3 text-sm" data-testid="enter-code">
                        <label className="flex flex-wrap items-center gap-2">
                          Code {c.clientName} received
                          <input value={codes[c.id] ?? ""} onChange={(e) => setCodes({ ...codes, [c.id]: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" placeholder="6 digits" className="h-10 w-32 rounded-lg border border-line bg-surface px-3 text-base tabular-nums tracking-widest outline-none focus:border-focus" data-testid="client-code" />
                        </label>
                        <button type="submit" disabled={!!busy || (codes[c.id] ?? "").length !== 6} className={`${btn} bg-primary text-on-primary`} data-testid="client-code-send">
                          {busy === `code:${c.id}` ? "Checking…" : "Unlock"}
                        </button>
                        <span className="text-xs text-muted">or wait until they press Confirm. The code works until {when(c.codeUntil)}.</span>
                      </form>
                    )}
                    {parts?.id === c.id && canOpen && (
                      <div className="w-full rounded-xl bg-soft p-4">
                        <PartsPicker off={parts.off} onChange={(off) => setParts({ id: c.id, off })} />
                        <button type="button" disabled={!!busy} onClick={() => void saveParts(c)} className={`${btn} mt-4 bg-primary text-on-primary`} data-testid="parts-save">
                          {busy === `parts:${c.id}` ? "Saving…" : "Save"}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <p className="mt-4 text-center text-xs text-faint">
          Handing over is for good: the business is the client&apos;s, and you can open it again only when they let you in.
        </p>
    </section>
  );
}
