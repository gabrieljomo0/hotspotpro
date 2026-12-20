"use client";

// What to type into the access points (or their controller) so their WiFi login is HotspotPro's
// portal and vouchers are checked by HotspotPro RADIUS. Omada field names follow TP-Link's
// "RADIUS Server with External Web Portal" guide (Omada Controller 5.x); OpenWrt names are
// CoovaChilli's own option names.

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

import { CopyValue, type RuijieSetup } from "@/components/dashboard/routers/ruijie/RuijieSetupSteps";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import type { CloudBrand } from "./cloudGateway";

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

export function CloudGatewaySteps({ gateway, onLoginUrl }: { gateway: RouterInfo; onLoginUrl: (url: string) => void }) {
  const brand = (gateway.cloudBrand ?? "other") as CloudBrand;
  const token = gateway.provisioningToken ?? "";
  const [setup, setSetup] = useState<RuijieSetup | null>(null);
  const [error, setError] = useState("");
  const [loginUrl, setLoginUrl] = useState(gateway.cloudLoginUrl ?? "");

  useEffect(() => {
    fetch("/api/routers/ruijie-setup", { cache: "no-store" })
      .then(async (r) => (r.ok ? (r.json() as Promise<RuijieSetup>) : Promise.reject(new Error((await r.json().catch(() => ({}))).message || "Could not load the settings."))))
      .then(setSetup)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!setup) return <p className="text-sm text-muted">Loading the settings…</p>;

  const portalOrigin = setup.portalUrl.replace(/\/portal\/?$/, "");
  const entry = `${portalOrigin}/portal/g/${brand}/${token}`;
  const r = setup.radius;
  const allow = setup.allowList;

  const radiusRows = (
    <>
      <Row label="RADIUS server"><CopyValue value={r.host} testId="cg-radius-host" /></Row>
      <Row label="Authentication port"><CopyValue value={String(r.authPort)} /></Row>
      <Row label="Accounting port"><CopyValue value={String(r.acctPort)} /></Row>
      <Row label="Shared secret / password"><CopyValue value={r.secret} /></Row>
    </>
  );

  return (
    <div className="space-y-4" data-testid="cg-steps">
      {!r.enabled && (
        <p className="flex gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-amber-800" data-testid="radius-off">
          <AlertTriangle size={18} className="shrink-0" />
          HotspotPro&apos;s RADIUS login server is not switched on for this server, so access points can&apos;t check vouchers yet. Contact HotspotPro support.
        </p>
      )}

      {brand === "omada" && (
        <ol className="space-y-4">
          <Step n={1} title="Make a guest WiFi">
            <p>In the Omada controller: Settings › Wireless Networks › create an <b>open</b> WiFi (no password) for customers.</p>
          </Step>
          <Step n={2} title="Create the portal">
            <p>Settings › Authentication › Portal › <b>Create New Portal</b>, for that WiFi:</p>
            <Row label="Authentication Type">External RADIUS Server</Row>
            {radiusRows}
            <Row label="RADIUS Accounting">On, interim update every 5 minutes</Row>
            <Row label="NAS ID (if asked)"><CopyValue value={gateway.name} /></Row>
            <Row label="Portal Customization">External Web Portal</Row>
            <Row label="External Web Portal URL"><CopyValue value={entry} testId="cg-entry" /></Row>
          </Step>
          <Step n={3} title="Let customers reach the login before paying">
            <p>Settings › Authentication › Portal › Access Control › <b>Pre-Authentication Access</b>: add each of these as a URL / domain:</p>
            {allow.map((h) => <Row key={h} label="Allow"><CopyValue value={h} /></Row>)}
            <p className="text-muted">Also add your mobile money provider&apos;s payment page if customers pay on the portal.</p>
          </Step>
        </ol>
      )}

      {brand === "openwrt" && (
        <ol className="space-y-4">
          <Step n={1} title="Install CoovaChilli">
            <p>On the OpenWrt device: System › Software, install <b>coova-chilli</b> (or <code>opkg install coova-chilli</code>), on the interface the customer WiFi uses.</p>
          </Step>
          <Step n={2} title="Enter these settings">
            <p>In <code>/etc/config/chilli</code> (or <code>/etc/chilli/config</code>):</p>
            <Row label="uamserver"><CopyValue value={entry} testId="cg-entry" /></Row>
            <Row label="uamsecret"><CopyValue value={gateway.chilliSecret ?? ""} /></Row>
            <Row label="radiusserver1"><CopyValue value={r.host} testId="cg-radius-host" /></Row>
            <Row label="radiusauthport"><CopyValue value={String(r.authPort)} /></Row>
            <Row label="radiusacctport"><CopyValue value={String(r.acctPort)} /></Row>
            <Row label="radiussecret"><CopyValue value={r.secret} /></Row>
            <Row label="radiusnasid"><CopyValue value={gateway.name} /></Row>
            <Row label="uamallowed"><CopyValue value={allow.join(",")} /></Row>
            <p className="text-muted">Restart chilli after saving. Speed and data limits come from each package.</p>
          </Step>
        </ol>
      )}

      {brand === "other" && (
        <ol className="space-y-4">
          <Step n={1} title="Make a guest WiFi">
            <p>On the access point or its controller, make an <b>open</b> WiFi (no password) for customers.</p>
          </Step>
          <Step n={2} title="Turn on the captive portal with RADIUS">
            <p>Find the captive portal (guest portal / hotspot / splash page) settings. Choose an <b>external portal</b> with <b>RADIUS</b> login:</p>
            <Row label="External portal URL"><CopyValue value={entry} testId="cg-entry" /></Row>
            {radiusRows}
            <Row label="NAS ID (if asked)"><CopyValue value={gateway.name} /></Row>
            <p className="text-muted">Turn on RADIUS accounting if it is offered, so HotspotPro sees data used and who is online.</p>
          </Step>
          <Step n={3} title="Let customers reach the login before paying">
            <p>Add these to the walled garden / free access list:</p>
            {allow.map((h) => <Row key={h} label="Allow"><CopyValue value={h} /></Row>)}
          </Step>
          <Step n={4} title="The access point's login address">
            <p>
              Most access points tell the portal where to send the voucher. If customers see &quot;did not say where to log in&quot;, type the access point&apos;s login address
              from its manual here (for example <code>http://192.168.1.1/login</code>).
            </p>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onLoginUrl(loginUrl.trim());
              }}
            >
              <input
                value={loginUrl}
                onChange={(e) => setLoginUrl(e.target.value)}
                placeholder="http://…/login"
                className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-focus"
                data-testid="cg-login-url"
              />
              <button type="submit" className="rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover">Save</button>
            </form>
          </Step>
        </ol>
      )}
    </div>
  );
}
