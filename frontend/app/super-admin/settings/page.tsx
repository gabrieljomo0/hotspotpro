"use client";

import { useState, type ReactNode } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";

import { Badge, Card, Loading, api, inputClass, primaryButton, useApi, when, PageInfo } from "../ui";

type Info = {
  settings: { signupOpen: boolean; signupAlerts: boolean; ownersGroupLink?: string; installersGroupLink?: string; agentsGroupLink?: string; clientsGroupLink?: string; publicPages?: boolean; watermark?: boolean };
  services: { key: string; label: string; ok: boolean; detail?: string; fix: string }[];
  system: {
    version: string; node: string; uptimeSeconds: number; production: boolean; dataDir: string; backendPort: string; publicUrl: string | null;
    setupCodeSet: boolean; radius: "off" | { authPort: number; acctPort: number }; businesses: number;
  };
};

const row = (label: string, value: ReactNode) => (
  <div className="flex flex-wrap justify-between gap-2 border-t border-line-soft px-4 py-2.5 text-sm first:border-t-0 md:px-5">
    <span className="text-muted">{label}</span>
    <span className="min-w-0 break-all font-semibold text-ink">{value}</span>
  </div>
);

/** The platform's WhatsApp groups: each new account is texted the link of its group. */
function GroupLinks({ settings, onSaved }: { settings: Info["settings"]; onSaved: () => Promise<unknown> | void }) {
  const [owners, setOwners] = useState(settings.ownersGroupLink ?? "");
  const [installers, setInstallers] = useState(settings.installersGroupLink ?? "");
  const [agents, setAgents] = useState(settings.agentsGroupLink ?? "");
  const [clients, setClients] = useState(settings.clientsGroupLink ?? "");
  const [msg, setMsg] = useState("");
  const dirty = owners !== (settings.ownersGroupLink ?? "") || installers !== (settings.installersGroupLink ?? "") || agents !== (settings.agentsGroupLink ?? "") || clients !== (settings.clientsGroupLink ?? "");
  async function save() {
    setMsg("");
    try {
      await api("/api/super/settings", { method: "PATCH", body: JSON.stringify({ ownersGroupLink: owners.trim(), installersGroupLink: installers.trim(), agentsGroupLink: agents.trim(), clientsGroupLink: clients.trim() }) });
      setMsg("Saved.");
      await onSaved();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Could not save.");
    }
  }
  const field = "mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm";
  return (
    <Card flush title="WhatsApp groups" subtitle="WhatsApp only lets people join with a link, so each new business owner, agent and installer is texted theirs when the account is created. For one group for everybody, paste the same link in each box. An empty box sends nothing.">
      <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Business owners&apos; group link
          <input value={owners} onChange={(e) => setOwners(e.target.value)} placeholder="https://chat.whatsapp.com/…" className={field} />
        </label>
        <label className="block text-sm font-semibold">
          Agents&apos; group link
          <input value={agents} onChange={(e) => setAgents(e.target.value)} placeholder="https://chat.whatsapp.com/…" className={field} />
        </label>
        <label className="block text-sm font-semibold">
          Installers&apos; group link
          <input value={installers} onChange={(e) => setInstallers(e.target.value)} placeholder="https://chat.whatsapp.com/…" className={field} />
        </label>
        <label className="block text-sm font-semibold">
          WiFi clients&apos; group link
          <input value={clients} onChange={(e) => setClients(e.target.value)} placeholder="https://chat.whatsapp.com/…" className={field} />
        </label>
      </div>
      <div className="flex items-center justify-end gap-2 px-5 pb-4">
        {msg && <span className="mr-auto text-xs font-semibold text-ink-2">{msg}</span>}
        <button type="button" disabled={!dirty} onClick={() => { setOwners(settings.ownersGroupLink ?? ""); setInstallers(settings.installersGroupLink ?? ""); setAgents(settings.agentsGroupLink ?? ""); setClients(settings.clientsGroupLink ?? ""); }} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" disabled={!dirty} onClick={() => void save()} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-40">
          Save
        </button>
      </div>
    </Card>
  );
}

type Account = { name: string; email: string; phone: string; lastLoginAt: string | null; createdAt: string };

/** The super admin's own sign-in: email (where sign-up alerts and reset links go), name and password. */
function MyAccount() {
  const { data, error, reload } = useApi<Account>("/api/super/account", 0);
  const [email, setEmail] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <Card flush title="My account"><Loading error={error} /></Card>;
  const shownEmail = email ?? data.email;
  const shownName = name ?? data.name;

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      const body: Record<string, string> = { currentPassword: current };
      if (shownEmail !== data!.email) body.email = shownEmail;
      if (shownName !== data!.name) body.name = shownName;
      if (newPassword) body.newPassword = newPassword;
      const r = await api<{ changed: string[] }>("/api/super/account", { method: "PATCH", body: JSON.stringify(body) });
      setMsg(`Saved: ${r.changed.join(", ")}.`);
      setCurrent("");
      setNewPassword("");
      setEmail(null);
      setName(null);
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card flush title="My account" subtitle="How you sign in. Sign-up alerts and password-reset links go to this email.">
      <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Name<input value={shownName} onChange={(e) => setName(e.target.value)} className={`mt-1.5 ${inputClass}`} /></label>
        <label className="block text-sm font-semibold">Sign-in email<input type="email" data-testid="super-email" value={shownEmail} onChange={(e) => setEmail(e.target.value)} className={`mt-1.5 ${inputClass}`} /></label>
        <label className="block text-sm font-semibold">New password <span className="font-normal text-faint">(leave empty to keep it)</span><PasswordInput autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={`mt-1.5 ${inputClass}`} /></label>
        <label className="block text-sm font-semibold">Current password <span className="font-normal text-faint">(to confirm)</span><PasswordInput autoComplete="current-password" data-testid="super-current" value={current} onChange={(e) => setCurrent(e.target.value)} className={`mt-1.5 ${inputClass}`} /></label>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 px-5 pb-4">
        <span className="mr-auto text-xs text-muted">{msg || `Last sign-in: ${when(data.lastLoginAt)}${data.phone ? ` · Phone: ${data.phone}` : ""}`}</span>
        <button type="button" disabled={busy || !current} onClick={() => void save()} className={primaryButton}>Save</button>
      </div>
    </Card>
  );
}

type Blocked = { address: string; why: string; at: number; until: number; refused: number };

/** Who the server turned away (backend: server/guard.ts). */
function Protection() {
  const { data, error, reload } = useApi<{ refused: number; blocked: Blocked[]; past: Blocked[] }>("/api/super/protection", 30_000);
  const [msg, setMsg] = useState("");
  if (!data) return <Card flush title="Protection"><Loading error={error} /></Card>;
  async function letIn(address: string) {
    setMsg("");
    try {
      await api("/api/super/protection", { method: "POST", body: JSON.stringify({ address }) });
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  const line = (b: Blocked, now: boolean) => (
    <div key={`${b.address}-${b.at}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft px-5 py-3 text-sm">
      <div className="min-w-0">
        <p className="break-all font-mono text-xs font-semibold text-ink">{b.address}</p>
        <p className="text-xs text-muted">{b.why} · {when(new Date(b.at).toISOString())} · {b.refused.toLocaleString()} turned away</p>
      </div>
      {now ? <button type="button" onClick={() => void letIn(b.address)} className="rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">Let in</button> : <Badge tone="grey">Over</Badge>}
    </div>
  );
  return (
    <div data-testid="protection-card">
      <Card flush title="Protection" subtitle="An address that sends far too many requests, or keeps trying what it may not do, is turned away by itself: 1 minute the first time, up to 2 hours when it goes on. Routers, the customers' login page and people who are signed in are not blocked with it.">
        {row("Requests turned away in 24 hours", data.refused.toLocaleString())}
        {row("Blocked now", data.blocked.length)}
        {data.blocked.map((b) => line(b, true))}
        {data.past.map((b) => line(b, false))}
        {msg && <p className="px-5 pb-3 text-xs font-semibold text-red-600">{msg}</p>}
      </Card>
    </div>
  );
}

function Services({ services }: { services: Info["services"] }) {
  const missing = services.filter((s) => !s.ok).length;
  return (
    <Card flush title="Services" subtitle={missing ? `${missing} not set up yet. Each one says what to do.` : "Everything is set up."}>
      {services.map((s) => (
        <div key={s.key} className="flex flex-wrap items-start justify-between gap-2 border-t border-line-soft px-5 py-3 text-sm first:border-t-0">
          <div className="min-w-0">
            <p className="font-semibold text-ink">{s.label}</p>
            <p className="text-xs text-muted">{s.ok ? s.detail ?? "Working." : s.fix}</p>
          </div>
          <Badge tone={s.ok ? "green" : "amber"}>{s.ok ? "Set up" : "Not set up"}</Badge>
        </div>
      ))}
    </Card>
  );
}

export default function SettingsPage() {
  const { data, error, reload } = useApi<Info>("/api/super/settings", 0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!data) return <Loading error={error} />;
  const { settings, system } = data;

  async function toggle(patch: Partial<Info["settings"]>) {
    setBusy(true);
    setProblem("");
    try {
      await api("/api/super/settings", { method: "PATCH", body: JSON.stringify(patch) });
      await reload();
    } catch (e) {
      setProblem(`Not changed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }
  const h = Math.floor(system.uptimeSeconds / 3600), m = Math.floor((system.uptimeSeconds % 3600) / 60);

  return (
    <>
      <PageInfo>Controls for the whole site.</PageInfo>

      {problem && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{problem}</p>}
      <MyAccount />
      <Services services={data.services} />

      <Card flush title="Public sign-up" subtitle="When on, anyone can create their own business account from the login page. When off, only you can add businesses.">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <p className="text-sm text-ink-2">New businesses may register: <Badge tone={settings.signupOpen ? "green" : "red"}>{settings.signupOpen ? "ON" : "OFF"}</Badge></p>
          <button type="button" role="switch" aria-checked={settings.signupOpen} disabled={busy} onClick={() => void toggle({ signupOpen: !settings.signupOpen })} aria-label="Public sign-up" className={`relative h-6 w-11 shrink-0 rounded-full transition ${settings.signupOpen ? "bg-primary" : "bg-line-strong"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${settings.signupOpen ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      </Card>

      <Card flush title="Sign-up alerts" subtitle="Get an email at your sign-in address each time a new business creates an account (needs email set up under Services).">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <p className="text-sm text-ink-2">Email me about new sign-ups: <Badge tone={settings.signupAlerts ? "green" : "grey"}>{settings.signupAlerts ? "ON" : "OFF"}</Badge></p>
          <button type="button" role="switch" aria-checked={settings.signupAlerts} disabled={busy} onClick={() => void toggle({ signupAlerts: !settings.signupAlerts })} aria-label="Sign-up alerts" className={`relative h-6 w-11 shrink-0 rounded-full transition ${settings.signupAlerts ? "bg-primary" : "bg-line-strong"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${settings.signupAlerts ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      </Card>

      <Card flush title="Public business pages" subtitle="Each business can choose its own web address name under Settings → Sites. When this is on, that address opens a public page for the business: its name, packages, contact numbers and WhatsApp group. When off, the names are still saved, but the addresses show 'not open yet'.">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <p className="text-sm text-ink-2">Business web addresses open a page: <Badge tone={settings.publicPages ? "green" : "grey"}>{settings.publicPages ? "ON" : "OFF"}</Badge></p>
          <button type="button" role="switch" data-testid="public-pages-switch" aria-checked={!!settings.publicPages} disabled={busy} onClick={() => void toggle({ publicPages: !settings.publicPages })} aria-label="Public business pages" className={`relative h-6 w-11 shrink-0 rounded-full transition ${settings.publicPages ? "bg-primary" : "bg-line-strong"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${settings.publicPages ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      </Card>

      <Card flush title="Watermark on printed vouchers" subtitle="hotspotpro.jomolin.com in very small print, a few times on each voucher, so that people see who made it. Businesses with their own brand do not get it.">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <p className="text-sm text-ink-2">Print the watermark: <Badge tone={settings.watermark === true ? "green" : "grey"}>{settings.watermark === true ? "ON" : "OFF"}</Badge></p>
          <button type="button" role="switch" data-testid="watermark-switch" aria-checked={settings.watermark === true} disabled={busy} onClick={() => void toggle({ watermark: settings.watermark !== true })} aria-label="Watermark on printed vouchers" className={`relative h-6 w-11 shrink-0 rounded-full transition ${settings.watermark === true ? "bg-primary" : "bg-line-strong"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all ${settings.watermark === true ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      </Card>

      <GroupLinks settings={settings} onSaved={reload} />

      <Protection />

      <Card flush title="This server">
        {row("Businesses", system.businesses)}
        {row("Mode", system.production ? "Production (live)" : "Development / testing")}
        {row("Public address", system.publicUrl ?? "Not set (HOTSPOTPRO_PUBLIC_URL)")}
        {row("Backend port", system.backendPort)}
        {row("RADIUS", system.radius === "off" ? "Off" : `UDP ${system.radius.authPort} (logins) and ${system.radius.acctPort} (usage)`)}
        {row("Setup code for the first account", system.setupCodeSet ? "Set" : "Not set")}
        {row("Data folder", <span className="font-mono text-xs">{system.dataDir}</span>)}
        {row("Node.js", system.node)}
        {row("Running for", `${h} h ${m} min`)}
      </Card>

      <Card flush title="Good to know">
        <ul className="list-disc space-y-2 px-9 py-4 text-sm text-ink-2">
          <li>Each business&apos;s data is kept completely separate. Use <strong>Open its dashboard</strong> on a business page to see and change anything it can.</li>
          <li>Every business&apos;s data is saved on the server and copied to the online database when one is connected.</li>
          <li>Suspending a business locks out its owner, agents and customers&apos; portal; its routers keep their current state.</li>
        </ul>
      </Card>
    </>
  );
}
