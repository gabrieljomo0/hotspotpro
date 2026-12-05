"use client";

// "My client sites": the WiFi businesses an account set up for clients (Installers → Clients in the
// dashboard; also the stand-alone portal of older installer-only accounts).
//  - New client site: a business that belongs to the client, built here by the installer.
//  - Hand over: the client gets a link to choose their password; the installer is then locked out.
//  - Afterwards the installer can only open it while the client has help access switched on
//    (client's Settings → Installer support). "Request help access" texts the client.

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Building2, LogOut, Plus, Send, Wrench, Lock, Unlock, ExternalLink, RefreshCw } from "lucide-react";

import { CommunityJoinBanner } from "@/components/community/Community";
import { purgeLocalCache } from "@/components/dashboard/context/localCache";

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
  supportRequestedAt: string | null;
};
type Data = { installer: { id: string; name: string; phone: string; email: string }; clients: Client[] };

const input = "h-11 w-full rounded-xl border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#1a1a1a]";

function when(ms: number) {
  return new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function StatusBadge({ c }: { c: Client }) {
  let text = "";
  let tone = "bg-[#f4f4f4] text-[#525252]";
  if (c.handover === "setup") {
    text = "Setting up";
    tone = "bg-blue-100 text-blue-700";
  } else if (c.support) {
    text = `Access open ${c.support.untilMs ? `until ${when(c.support.untilMs)}` : "until the client turns it off"} · ${c.support.mode === "view" ? "view only" : "can make changes"}`;
    tone = "bg-[#dcfce7] text-[#15803d]";
  } else if (!c.clientSignedIn) {
    text = "Handed over · client has not signed in yet";
    tone = "bg-amber-100 text-amber-700";
  } else {
    text = c.supportRequestedAt ? "Locked · help access requested" : "Locked";
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${tone}`} data-testid="client-status">
      {c.handover === "done" && (c.support ? <Unlock size={12} /> : <Lock size={12} />)}
      {text}
    </span>
  );
}

export function PlatformInstallerPortal({ embedded = false }: { embedded?: boolean }) {
  const handedName = useSearchParams().get("handed");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(handedName ? `"${handedName}" was handed over. The owner got a text to choose their password.` : "");
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ clientName: "", clientPhone: "", clientEmail: "", businessName: "" });

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/installer/clients", { cache: "no-store" });
      if (r.status === 401) {
        window.location.assign("/login");
        return;
      }
      setData(await r.json());
    } catch {
      setError("Could not reach the server. Try again in a moment.");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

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
    setForm({ clientName: "", clientPhone: "", clientEmail: "", businessName: "" });
    setAdding(false);
    await load();
    await open(body.client);
  }

  async function open(c: Client) {
    const body = await call(`open:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/open`);
    if (!body) return;
    purgeLocalCache(); // never mix one client's data with another's cached copy
    window.location.assign(body.redirect ?? "/dashboards");
  }

  async function handOver(c: Client, resend: boolean) {
    const ask = resend
      ? `Send ${c.clientName} a new sign-in link? The old one stops working.`
      : `Hand "${c.businessName}" over to ${c.clientName} now?\n\nThey get a text with a link to choose their password. After that you can only open it when they allow it.`;
    if (!window.confirm(ask)) return;
    const body = await call(`hand:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/dispatch`);
    if (!body) return;
    if (body.link) setLink({ name: c.clientName, url: body.link });
    else setNotice(`Sent. ${c.clientName} got a text with the link to choose their password.`);
    await load();
  }

  async function requestHelp(c: Client) {
    const body = await call(`req:${c.id}`, `/api/installer/clients/${encodeURIComponent(c.id)}/request`);
    if (!body) return;
    setNotice(
      body.sent
        ? `Asked. ${c.clientName} got a text; they can open access in Settings → Installer support.`
        : `Asked. The text could not be sent, so tell ${c.clientName} to open Settings → Installer support in their dashboard.`,
    );
    await load();
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    purgeLocalCache();
    window.location.assign("/login");
  }

  const clients = data?.clients ?? [];
  const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition disabled:opacity-50";

  return (
    <Wrapper embedded={embedded}>
        {embedded ? (
          <div className="mb-6">
            <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Client sites</h2>
            <p className="text-sm text-[#737373] md:text-base">
              Build a complete WiFi business for a client, hand it over, and help later only when they allow it.
            </p>
          </div>
        ) : (
        <>
        <CommunityJoinBanner title="Join the HotspotPro installers' WhatsApp group" text="for setup tips and support." />
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1a1a1a] text-white">
              <Wrench size={20} />
            </div>
            <div>
              <p className="text-xl font-black">{data ? `Welcome, ${data.installer.name.split(" ")[0] || "installer"}` : "Installer"}</p>
              <p className="text-xs text-[#737373]">Installer account · you build WiFi businesses for your clients</p>
            </div>
          </div>
          <button type="button" onClick={signOut} className={`${btn} border border-[#e6e6e6] bg-white text-[#525252] hover:bg-[#fafafa]`}>
            <LogOut size={14} /> Sign out
          </button>
        </div>
        </>
        )}

        {notice && <p className="mb-4 rounded-xl bg-white p-3 text-sm font-semibold text-[#15803d]" data-testid="installer-notice">{notice}</p>}
        {error && <p className="mb-4 rounded-xl bg-white p-3 text-sm font-semibold text-[#b91c1c]" data-testid="installer-error">{error}</p>}
        {link && (
          <div className="mb-4 rounded-xl border-2 border-[#1a1a1a] bg-white p-4 text-sm" data-testid="installer-link">
            <p className="font-bold">The text could not be sent. Give {link.name} this link to choose their password (it works for 7 days, once):</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-[#f4f4f4] px-2 py-1 text-xs">{link.url}</code>
              <button type="button" onClick={() => navigator.clipboard?.writeText(link.url)} className={`${btn} bg-[#1a1a1a] text-white`}>
                Copy link
              </button>
            </div>
          </div>
        )}

        <section className="mb-5 rounded-2xl border border-[#e6e6e6] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">New client site</h2>
              <p className="text-xs text-[#737373]">
                Make a WiFi business that belongs to your client. You build it (sites, routers, packages, portal), then hand it over.
              </p>
            </div>
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className={`${btn} bg-[#1a1a1a] text-white`} data-testid="new-client">
                <Plus size={14} /> New client site
              </button>
            )}
          </div>
          {adding && (
            <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="new-client-form">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#525252]">Client&apos;s full name</span>
                <input required value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#525252]">Client&apos;s phone (they sign in with it)</span>
                <input required type="tel" placeholder="024 123 4567" value={form.clientPhone} onChange={(e) => setForm({ ...form, clientPhone: e.target.value })} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#525252]">Business name</span>
                <input required value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#525252]">Client&apos;s email (optional)</span>
                <input type="email" value={form.clientEmail} onChange={(e) => setForm({ ...form, clientEmail: e.target.value })} className={input} />
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" disabled={busy === "new"} className={`${btn} bg-[#1a1a1a] text-white`}>
                  {busy === "new" ? "Creating…" : "Create and start building"}
                </button>
                <button type="button" onClick={() => setAdding(false)} className={`${btn} border border-[#e6e6e6] text-[#525252]`}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-[#e6e6e6] bg-white">
          <div className="flex items-center justify-between border-b border-[#f4f4f4] px-5 py-4">
            <h2 className="text-base font-bold">My clients</h2>
            <button type="button" onClick={() => void load()} className="text-[#737373] hover:text-[#1a1a1a]" aria-label="Refresh">
              <RefreshCw size={15} />
            </button>
          </div>
          {!data ? (
            <p className="px-5 py-8 text-center text-sm text-[#a3a3a3]">Loading…</p>
          ) : clients.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-[#a3a3a3]">No clients yet. Press New client site to build your first one.</p>
          ) : (
            <ul data-testid="installer-clients">
              {clients.map((c) => {
                const canOpen = c.handover === "setup" || !!c.support;
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f4f4f4] px-5 py-4 first:border-t-0">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-bold">
                        <Building2 size={15} className="shrink-0 text-[#737373]" /> {c.businessName}
                      </p>
                      <p className="text-xs text-[#737373]">
                        {c.clientName} · {c.clientPhone}
                        {c.clientEmail ? ` · ${c.clientEmail}` : ""}
                      </p>
                      <div className="mt-1.5">
                        <StatusBadge c={c} />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canOpen ? (
                        <button type="button" disabled={!!busy} onClick={() => open(c)} className={`${btn} bg-[#1a1a1a] text-white`} data-testid="open-client">
                          <ExternalLink size={13} /> {busy === `open:${c.id}` ? "Opening…" : c.handover === "setup" ? "Continue building" : "Open dashboard"}
                        </button>
                      ) : (
                        <button type="button" disabled={!!busy} onClick={() => requestHelp(c)} className={`${btn} border border-[#1a1a1a] text-[#1a1a1a]`} data-testid="request-help">
                          <Unlock size={13} /> {busy === `req:${c.id}` ? "Asking…" : "Request help access"}
                        </button>
                      )}
                      {c.handover === "setup" && (
                        <button type="button" disabled={!!busy} onClick={() => handOver(c, false)} className={`${btn} border border-[#1a1a1a] text-[#1a1a1a]`} data-testid="hand-over">
                          <Send size={13} /> Hand over to client
                        </button>
                      )}
                      {c.handover === "done" && !c.clientSignedIn && (
                        <button type="button" disabled={!!busy} onClick={() => handOver(c, true)} className={`${btn} border border-[#e6e6e6] text-[#525252]`}>
                          <Send size={13} /> Send link again
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <p className="mt-4 text-center text-xs text-[#a3a3a3]">
          After handover your clients keep full control, including their routers. You can only open their dashboard while they allow it.
        </p>
    </Wrapper>
  );
}

function Wrapper({ embedded, children }: { embedded: boolean; children: ReactNode }) {
  if (embedded) return <section className="w-full max-w-4xl">{children}</section>;
  return (
    <main className="min-h-screen bg-[#f4f4f4] px-4 py-8 text-[#1a1a1a] sm:py-12">
      <div className="mx-auto max-w-3xl">{children}</div>
    </main>
  );
}
