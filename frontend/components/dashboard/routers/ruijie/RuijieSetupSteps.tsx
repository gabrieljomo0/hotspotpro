"use client";

// What to enter for a Ruijie device so its WiFi login is HotspotPro's portal and vouchers are checked by
// HotspotPro RADIUS. Gateway menu paths and field names follow Ruijie's RG-EG Series ReyeeOS 2.410
// Configuration Guide, sections 8.1.4 (Third-party Authentication) and 15.6.4 (RADIUS Server). Routers and
// cloud-managed access points use the same values; their menus are worded generally because we have not
// checked them on real devices.

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Copy } from "lucide-react";

import type { RuijieKind } from "@/components/dashboard/data/dashboard-data";

export type RuijieSetup = {
  portalUrl: string;
  allowList: string[];
  radius: { enabled: boolean; host: string; authPort: number; acctPort: number; secret: string };
};

export function CopyValue({ value, testId }: { value: string; testId?: string }) {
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


export function RuijieSetupSteps({ token, kind = "gateway" }: { token: string; kind?: RuijieKind }) {
  const gateway = kind === "gateway";
  const ap = kind === "ap";
  const where = ap ? "In Ruijie Cloud, open the project the access point is in" : gateway ? "" : "In Ruijie Cloud (or the router's web page)";
  const [setup, setSetup] = useState<RuijieSetup | null>(null);
  const [setupError, setSetupError] = useState("");

  useEffect(() => {
    fetch("/api/routers/ruijie-setup", { cache: "no-store" })
      .then(async (r) => (r.ok ? (r.json() as Promise<RuijieSetup>) : Promise.reject(new Error((await r.json().catch(() => ({}))).message || "Could not load the settings."))))
      .then(setSetup)
      .catch((e: Error) => setSetupError(e.message));
  }, []);

  if (setupError) return <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{setupError}</p>;
  if (!setup) return <p className="text-sm text-muted">Loading the settings…</p>;
  const radiusHostIsIp = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(setup.radius.host);

  return (
    <div className="space-y-4">
      {!setup.radius.enabled && (
        <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="radius-off">
          <AlertTriangle size={18} className="shrink-0" />
          HotspotPro&apos;s RADIUS login server is not switched on for this server, so a Ruijie device can&apos;t check vouchers yet.
          Contact HotspotPro support before setting it up.
        </p>
      )}
      {!gateway && (
        <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="ruijie-kind-note">
          <AlertTriangle size={18} className="shrink-0" />
          <span>
            HotspotPro has been set up from Ruijie&apos;s gateway guide; this {ap ? "access point" : "router"} has not been tested yet. The menu names below may be worded
            differently on your firmware: look for the same field names and enter these values. If your firmware has no third-party (external) portal option, tell HotspotPro support the model.
          </span>
        </p>
      )}
          <ol className="space-y-4" data-testid="ruijie-steps">
            <Step n={1} title="Make a guest WiFi">
              {ap ? (
                <p>{where} and make an <b>Open</b> guest WiFi (no password) for the access point.</p>
              ) : (
                <p>On Ruijie Cloud or the {gateway ? "gateway" : "router"}&apos;s web page, make an <b>Open</b> guest WiFi (no password) on its own VLAN. Note the VLAN name and its IP range.</p>
              )}
            </Step>

            <Step n={2} title="Add HotspotPro as the RADIUS server">
              {gateway ? (
                <p>Network-Wide › Workspace › Network-Wide › 802.1x Authentication › <b>RADIUS Server Management</b> › Add Server Group:</p>
              ) : (
                <p>{where}, find the <b>RADIUS server</b> settings (often under Authentication) and add a server:</p>
              )}
              <Row label="Server IP"><CopyValue value={setup.radius.host} testId="ruijie-radius-host" /></Row>
              <Row label="Auth Port"><CopyValue value={String(setup.radius.authPort)} /></Row>
              <Row label="Accounting Port"><CopyValue value={String(setup.radius.acctPort)} /></Row>
              <Row label="Shared Password"><CopyValue value={setup.radius.secret} /></Row>
              {!radiusHostIsIp && <p className="text-amber-700">Ruijie asks for an IP address here. If it refuses this name, ask HotspotPro support for the server&apos;s IP.</p>}
            </Step>

            <Step n={3} title="Turn on Third-party Authentication">
              {gateway ? (
                <p>One-Device › Gateway › Config › Authentication › Web Authentication › <b>Cloud Auth</b>:</p>
              ) : (
                <p>{where}, open the <b>Authentication</b> (captive portal) settings for the guest WiFi and choose the <b>third-party / external portal</b> option:</p>
              )}
              <Row label="Authentication">On</Row>
              <Row label="Server Type">Third-party Authentication</Row>
              <Row label="Auth Server URL"><CopyValue value={setup.portalUrl} testId="ruijie-portal-url" /></Row>
              <Row label="Client Escape">Off (otherwise everyone gets free internet when the server can&apos;t be reached)</Row>
              <Row label="Authentication Type">RADIUS</Row>
              <Row label="RADIUS Encryption">PAP</Row>
              <Row label="Auth / Accounting Server Group">The HotspotPro group from step 2 (both)</Row>
              <Row label={ap ? "Apply to" : "Net List"}>{ap ? "The guest WiFi (SSID) from step 1" : "Add the guest VLAN and its IP range"}</Row>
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
                        <td className="py-1.5">{p.value ? <CopyValue value={p.value(token)} /> : <span className="text-muted">(filled in by the device)</span>}</td>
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
              <p>Add these to the {ap ? "portal" : gateway ? "gateway" : "router"}&apos;s allow list (walled garden) so phones can open the login page before they log in:</p>
              {setup.allowList.map((h) => <div key={h}><CopyValue value={h} /></div>)}
            </Step>

            <Step n={6} title="Test it">
              <p>Connect a phone to the guest WiFi. The HotspotPro login page should open. Type a voucher from Vouchers and tap Connect: the phone should go online.</p>
              <p>If the login page opens but Connect doesn&apos;t get the phone online, tell HotspotPro support which {ap ? "access point" : gateway ? "gateway" : "router"} model and ReyeeOS version you have.</p>
            </Step>
          </ol>
    </div>
  );
}
