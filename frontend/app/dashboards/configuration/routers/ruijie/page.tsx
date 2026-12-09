"use client";

// Add a Ruijie (Reyee EG) gateway. The gateway's own "Third-party Authentication" (ReyeeOS 2.237 or
// later) sends customers to HotspotPro's WiFi portal and checks each voucher with HotspotPro RADIUS.
// Nothing is pushed onto the gateway: this page saves the gateway and lists exactly what to type into it.
// Field names follow Ruijie's RG-EG Series ReyeeOS 2.410 Configuration Guide, section 8.1.4.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";

type Setup = {
  portalUrl: string;
  allowList: string[];
  radius: { enabled: boolean; host: string; authPort: number; acctPort: number; secret: string };
};

function newToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function CopyValue({ value, testId }: { value: string; testId?: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <code className="break-all rounded bg-soft px-2 py-1 text-xs text-ink" data-testid={testId}>{value}</code>
      <button
        type="button"
        aria-label="Copy"
        className="shrink-0 rounded p-1 text-muted hover:bg-soft"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1500);
          });
        }}
      >
        {done ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </span>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="rounded-2xl border border-line bg-surface p-5">
      <p className="mb-3 flex items-center gap-3 font-bold text-ink">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm text-on-primary">{n}</span>
        {title}
      </p>
      <div className="space-y-2 text-sm text-ink-2">{children}</div>
    </li>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[220px_1fr] sm:items-center">
      <span className="text-muted">{label}</span>
      <span>{children}</span>
    </div>
  );
}

const PARAMS: { name: string; type: string; value?: (token: string) => string }[] = [
  { name: "rt", type: "other", value: (t) => t },
  { name: "vendor", type: "other", value: () => "ruijie" },
  { name: "login_url", type: "login_url" },
  { name: "client_mac", type: "client_mac" },
  { name: "client_ip", type: "client_ip" },
  { name: "ssid", type: "ssid" },
  { name: "orig_url", type: "orig_url" },
];

export default function AddRuijiePage() {
  const navigate = useRouter();
  const { routers, businessLocations, addRouter, showToast } = useDashboard();
  const [name, setName] = useState("");
  const [siteChoice, setSiteChoice] = useState<string>(businessLocations[0]?.id ?? "__new__");
  const [newSiteName, setNewSiteName] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [setupError, setSetupError] = useState("");

  // Opened again later (…/ruijie?rt=<token>): show that gateway's settings.
  useEffect(() => {
    const existing = new URLSearchParams(window.location.search).get("rt");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address after hydration
    if (existing) setToken(existing);
  }, []);

  useEffect(() => {
    fetch("/api/routers/ruijie-setup", { cache: "no-store" })
      .then(async (r) => (r.ok ? (r.json() as Promise<Setup>) : Promise.reject(new Error((await r.json().catch(() => ({}))).message || "Could not load the settings."))))
      .then(setSetup)
      .catch((e: Error) => setSetupError(e.message));
  }, []);

  const saved = token ? routers.find((r) => r.provisioningToken === token) : null;

  function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || (siteChoice === "__new__" && !newSiteName.trim())) return;
    const t = newToken();
    addRouter({
      name: name.trim(),
      siteId: siteChoice !== "__new__" ? siteChoice : undefined,
      newSiteName: siteChoice === "__new__" ? newSiteName.trim() : undefined,
      hotspotEnabled: true,
      loginMode: "cloud",
      hasWireless: false,
      provisioningToken: t,
      vendor: "Ruijie",
    });
    setToken(t);
    window.history.replaceState(null, "", `?rt=${t}`);
    showToast(`Ruijie gateway "${name.trim()}" added. Now enter the settings below on the gateway.`);
  }

  const radiusHostIsIp = !!setup && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(setup.radius.host);

  return (
    <section className="mx-auto w-full max-w-3xl">
      <BackLink />
      <div className="mb-1 text-xs text-faint">Routers <span className="mx-1">›</span> Add Ruijie gateway</div>
      <h1 className="mb-2 text-3xl font-black text-ink md:text-4xl">Add a Ruijie gateway</h1>
      <p className="mb-6 text-sm text-muted md:text-base">
        For Ruijie Reyee <b>EG</b> gateways running ReyeeOS 2.237 or later. Your customers see the HotspotPro WiFi login page,
        buy or type a voucher, and the gateway checks it with HotspotPro. Ruijie access points work behind the gateway; they can&apos;t do this on their own.
      </p>

      {setupError && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{setupError}</p>}
      {setup && !setup.radius.enabled && (
        <p className="mb-4 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="radius-off">
          <AlertTriangle size={18} className="shrink-0" />
          HotspotPro&apos;s RADIUS login server is not switched on for this server, so a Ruijie gateway can&apos;t check vouchers yet.
          Contact HotspotPro support before setting up the gateway.
        </p>
      )}

      {!saved ? (
        <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-ink">Gateway name</span>
            <input className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hostel EG105G" required data-testid="ruijie-name" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-ink">Site</span>
            <select className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={siteChoice} onChange={(e) => setSiteChoice(e.target.value)}>
              {businessLocations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="__new__">+ New site</option>
            </select>
          </label>
          {siteChoice === "__new__" && (
            <input className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} placeholder="New site name" required />
          )}
          <button type="submit" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="ruijie-save">
            Add gateway and show its settings
          </button>
        </form>
      ) : !setup ? null : (
        <ol className="space-y-4" data-testid="ruijie-steps">
          <Step n={1} title="Make a guest WiFi">
            <p>On Ruijie Cloud or the gateway&apos;s web page, make an <b>Open</b> guest WiFi (no password) on its own VLAN. Note the VLAN name and its IP range.</p>
          </Step>

          <Step n={2} title="Add HotspotPro as the RADIUS server">
            <p>Network-Wide › Workspace › Network-Wide › 802.1x Authentication › <b>RADIUS Server Management</b> › Add Server Group:</p>
            <Row label="Server IP"><CopyValue value={setup.radius.host} testId="ruijie-radius-host" /></Row>
            <Row label="Auth Port"><CopyValue value={String(setup.radius.authPort)} /></Row>
            <Row label="Accounting Port"><CopyValue value={String(setup.radius.acctPort)} /></Row>
            <Row label="Shared Password"><CopyValue value={setup.radius.secret} /></Row>
            {!radiusHostIsIp && <p className="text-amber-700">Ruijie asks for an IP address here. If it refuses this name, ask HotspotPro support for the server&apos;s IP.</p>}
          </Step>

          <Step n={3} title="Turn on Third-party Authentication">
            <p>One-Device › Gateway › Config › Authentication › Web Authentication › <b>Cloud Auth</b>:</p>
            <Row label="Authentication">On</Row>
            <Row label="Server Type">Third-party Authentication</Row>
            <Row label="Auth Server URL"><CopyValue value={setup.portalUrl} testId="ruijie-portal-url" /></Row>
            <Row label="Client Escape">Off (otherwise everyone gets free internet when the server can&apos;t be reached)</Row>
            <Row label="Authentication Type">RADIUS</Row>
            <Row label="RADIUS Encryption">PAP</Row>
            <Row label="Auth / Accounting Server Group">The HotspotPro group from step 2 (both)</Row>
            <Row label="Net List">Add the guest VLAN and its IP range</Row>
          </Step>

          <Step n={4} title="Set the custom parameters">
            <p>Click <b>Customized Parameter</b> next to Server Type and set <b>Parameter template</b> to <b>Custom</b>. Request method: <b>GET</b>.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="ruijie-params">
                <thead><tr className="text-xs text-muted"><th className="py-1 pr-3">Parameter name</th><th className="py-1 pr-3">Type</th><th className="py-1">Val</th></tr></thead>
                <tbody>
                  {PARAMS.map((p) => (
                    <tr key={p.name} className="border-t border-line">
                      <td className="py-1.5 pr-3"><code>{p.name}</code></td>
                      <td className="py-1.5 pr-3">{p.type}</td>
                      <td className="py-1.5">{p.value ? <CopyValue value={p.value(token!)} /> : <span className="text-muted">(filled in by the gateway)</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="pt-2">Login Parameters:</p>
            <Row label="Name"><CopyValue value="username" /></Row>
            <Row label="Password"><CopyValue value="password" /></Row>
            <Row label="Post Url"><CopyValue value="dst" /></Row>
          </Step>

          <Step n={5} title="Let the login page through before payment">
            <p>Add these to the gateway&apos;s allow list (walled garden) so phones can open the login page before they log in:</p>
            {setup.allowList.map((h) => <div key={h}><CopyValue value={h} /></div>)}
          </Step>

          <Step n={6} title="Test it">
            <p>Connect a phone to the guest WiFi. The HotspotPro login page should open. Type a voucher from Vouchers and tap Connect: the phone should go online.</p>
            <p>If the login page opens but Connect doesn&apos;t get the phone online, tell HotspotPro support which gateway model and ReyeeOS version you have.</p>
            <button type="button" className="mt-2 h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-soft" onClick={() => navigate.push("/dashboards/configuration/routers")}>
              Done, back to Routers
            </button>
          </Step>
        </ol>
      )}
    </section>
  );
}
