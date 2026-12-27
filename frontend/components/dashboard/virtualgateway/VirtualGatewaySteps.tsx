"use client";

// What to type into a device plugged into a Virtual Gateway so its WiFi login is HotspotPro's portal
// and vouchers are checked by HotspotPro RADIUS. One set of steps per brand. Omada field names follow
// TP-Link's "RADIUS Server with External Web Portal" guide (Omada Controller 5.x), and the ones for an EAP alone
// its "External Web Portal (Standalone Mode)" guide; Cudy names are the ones on its Captive Portal page (CoovaChilli); OpenWrt names are
// CoovaChilli's own option names; Ruijie reuses the Ruijie steps; MikroTik uses RouterOS commands.

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

import { CopyValue, RuijieSetupSteps, type RuijieSetup } from "@/components/dashboard/routers/ruijie/RuijieSetupSteps";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { DEVICE_BRANDS } from "@/components/dashboard/routers/deviceBrands";
import { VG_BRANDS, nasIdOf, type VgBrand, type VgDevice } from "./virtualGateway";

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

function Script({ text, testId }: { text: string; testId?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-soft p-3 pr-20 font-mono text-xs text-ink" data-testid={testId}>{text}</pre>
      <button
        type="button"
        onClick={() => void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
        className="absolute right-2 top-2 rounded-lg border border-line bg-surface px-2 py-1 text-xs font-semibold text-ink hover:bg-soft"
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function VirtualGatewaySteps({ gateway, brand, device, onLoginUrl }: { gateway: RouterInfo; brand: VgBrand; /** The device being set up: it may have a NAS ID of its own. */ device?: VgDevice | null; onLoginUrl: (url: string) => void }) {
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

  if (brand === "ruijie") return <RuijieSetupSteps token={token} kind="ap" />;
  if (error) return <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!setup) return <p className="text-sm text-muted">Loading the settings…</p>;

  const portalOrigin = setup.portalUrl.replace(/\/portal\/?$/, "");
  const entry = `${portalOrigin}/portal/g/${brand}/${token}`;
  const r = setup.radius;
  const allow = setup.allowList;
  const nasId = nasIdOf(gateway, device);

  const test = (
    <Step n={4} title="Test it">
      <p>Join the WiFi with a phone. Your login page should open. Type a voucher and tap Connect: the phone should go online, and show under the device here.</p>
    </Step>
  );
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
            <Row label="Authentication Mode (if asked)">PAP</Row>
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
          {test}
        </ol>
      )}

      {brand === "eap" && (
        <ol className="space-y-4">
          <Step n={1} title="Make a guest WiFi">
            <p>Open the access point&apos;s own web page and make an <b>open</b> WiFi (no password) for customers.</p>
          </Step>
          <Step n={2} title="Turn on the portal">
            <p>Open <b>Portal</b> on the access point, for that WiFi:</p>
            <Row label="Authentication Type">External RADIUS Server</Row>
            {radiusRows}
            <Row label="Authentication Mode (if asked)">PAP</Row>
            <Row label="NAS ID (if asked)"><CopyValue value={nasId} /></Row>
            <Row label="Portal Customization">External Web Portal</Row>
            <Row label="External Web Portal URL"><CopyValue value={entry} testId="cg-entry" /></Row>
            <p className="text-muted">Turn on RADIUS accounting if it is offered, so HotspotPro sees data used and who is online.</p>
          </Step>
          <Step n={3} title="Let customers reach the login before paying">
            <p>In <b>Free Authentication Policy</b>, add these addresses. Without them the login page stays blank:</p>
            {allow.map((h) => <Row key={h} label="Allow"><CopyValue value={h} /></Row>)}
            <p className="text-muted">Also add your payment company&apos;s page if customers pay on the login page.</p>
          </Step>
          {test}
        </ol>
      )}

      {brand === "cudy" && (
        <ol className="space-y-4">
          <Step n={1} title="Make it the router of its own Wi-Fi">
            <p>Plug the internet cable into its WAN port and set it to <b>Wireless Router</b> mode, not Access Point mode. Cudy&apos;s login page works only in router mode.</p>
            <p>{DEVICE_BRANDS.Cudy.firmware}</p>
            <p className="text-muted">You do these steps on the Cudy&apos;s own web page. No Cudy app or Cudy account is needed.</p>
          </Step>
          <Step n={2} title="Turn on the captive portal">
            <p>Open <b>General Settings › Captive Portal</b>. If there is no such page, this model cannot run the login itself: plug it in behind a MikroTik instead.</p>
            <Row label="Enable">On</Row>
            <Row label="Interface">Tick every Wi-Fi your customers use (2.4G and 5G)</Row>
            <Row label="Captive Portal URL">Leave empty</Row>
            <Row label="Profile">Manual</Row>
            <Row label="UAM Server"><CopyValue value={entry} testId="cg-entry" /></Row>
            <Row label="UAM Secret">{gateway.chilliSecret ? <CopyValue value={gateway.chilliSecret} testId="cudy-uam-secret" /> : "Leave empty"}</Row>
            <Row label="RADIUS server 1"><CopyValue value={r.host} testId="cg-radius-host" /></Row>
            <Row label="RADIUS server 2">The same as server 1</Row>
            <Row label="RADIUS Secret"><CopyValue value={r.secret} /></Row>
            <Row label="RADIUS NAS ID"><CopyValue value={nasId} testId="cg-nas" /></Row>
            <Row label="Preferred DNS"><CopyValue value="8.8.8.8" /></Row>
          </Step>
          <Step n={3} title="Let customers reach the login before paying">
            <p>On the same page, add each of these to both <b>UAM Allowed</b> and <b>UAM Domain</b>, then <b>Save &amp; Apply</b>:</p>
            {allow.map((h) => <Row key={h} label="Allow"><CopyValue value={h} /></Row>)}
            <p className="text-muted">Also add your payment company&apos;s page if customers pay on the login page.</p>
          </Step>
          <Step n={4} title="Test it">
            <p>Join its Wi-Fi with a phone. Your login page should open. Type a voucher and tap Connect: the phone should go online, and show under the device here.</p>
            <p>The login covers this Cudy&apos;s own Wi-Fi only. People on another access point plugged in behind it go online without paying, so set up each Cudy with these steps, or use a MikroTik in front of them all.</p>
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
            <Row label="radiusnasid"><CopyValue value={nasId} testId="cg-nas" /></Row>
            <Row label="uamallowed"><CopyValue value={allow.join(",")} /></Row>
            <p className="text-muted">Restart chilli after saving. Speed and data limits come from each package.</p>
          </Step>
        </ol>
      )}

      {brand === "unifi" && (
        <ol className="space-y-4">
          <Step n={1} title="Add HotspotPro as a RADIUS server">
            <p>UniFi Network › Settings › Profiles › <b>RADIUS</b> › Create New:</p>
            {radiusRows}
            <Row label="Accounting">On, interim update every 5 minutes</Row>
          </Step>
          <Step n={2} title="Turn on the hotspot for a guest WiFi">
            <p>Make an <b>open</b> guest WiFi, then open its Hotspot / Guest Portal settings and set <b>Authentication</b> to <b>RADIUS</b> with the profile from step 1.</p>
            <p className="text-muted">Customers type their code on UniFi&apos;s own login page. HotspotPro checks it and sets the time, data and speed.</p>
          </Step>
          <Step n={3} title="Let customers buy a code">
            <p>Under the portal&apos;s <b>Pre-Authorization Allowances</b>, allow these, so the page where codes are bought opens before login:</p>
            {allow.map((h) => <Row key={h} label="Allow"><CopyValue value={h} /></Row>)}
            <Row label="Buy-a-code page"><CopyValue value={entry} testId="cg-entry" /></Row>
            <p className="text-muted">Put the buy-a-code page on UniFi&apos;s login page (its text or link) or on a poster. After paying, the customer sees their code to type in.</p>
          </Step>
        </ol>
      )}

      {brand === "mikrotik" && (
        <ol className="space-y-4">
          <Step n={1} title="Before you start">
            <p>
              This is for a MikroTik (cAP, wAP, hAP) used as an access point on this virtual gateway, set up by hand. A MikroTik that runs your whole site is added under
              Routers instead, and that setup is not changed by this.
            </p>
            <p>The MikroTik needs a hotspot on its WiFi (IP › Hotspot › Hotspot Setup) before these steps.</p>
          </Step>
          <Step n={2} title="Point its hotspot at HotspotPro">
            <p>Paste this in its Terminal (WinBox › New Terminal):</p>
            <Script
              testId="vg-mikrotik-script"
              text={[
                `/system identity set name="${gateway.name.replace(/"/g, "")}"`,
                `/radius add service=hotspot address=${r.host} secret="${r.secret}" authentication-port=${r.authPort} accounting-port=${r.acctPort}`,
                `/ip hotspot profile set [find] use-radius=yes radius-accounting=yes radius-interim-update=5m`,
                ...allow.map((h) => `/ip hotspot walled-garden add dst-host=${h}`),
              ].join("\n")}
            />
            {!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(r.host) && (
              <p className="text-muted">RouterOS needs an IP address for the RADIUS server: replace <code>{r.host}</code> with its IP (ping it from the MikroTik to see it).</p>
            )}
          </Step>
          <Step n={3} title="Send customers to the HotspotPro login page">
            <p>Files › hotspot › replace <code>login.html</code> with this (keeps the MikroTik&apos;s own login address so the code goes back to it):</p>
            <Script
              text={`<html><head><meta http-equiv="refresh" content="0; url=${entry}?link-login-only=$(link-login-only)&mac=$(mac)&ip=$(ip)&dst=$(link-orig-esc)"></head><body></body></html>`}
            />
          </Step>
        </ol>
      )}

      {(brand === "other" || brand === "grandstream") && (
        <ol className="space-y-4">
          <Step n={1} title="Make a guest WiFi">
            <p>On the {VG_BRANDS[brand].label === "Other brand" ? "device" : VG_BRANDS[brand].label} access point or its controller, make an <b>open</b> WiFi (no password) for customers.</p>
          </Step>
          <Step n={2} title="Turn on the captive portal with RADIUS">
            <p>
              {brand === "grandstream"
                ? "GWN Manager › Captive Portal › Policy List › Add: Splash Page External, Authentication RADIUS."
                : "Find the captive portal (guest portal / hotspot / splash page) settings. Choose an external portal with RADIUS login."}
            </p>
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
              Most devices tell the portal where to send the voucher. If customers see &quot;did not say where to log in&quot;, type the device&apos;s login address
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
