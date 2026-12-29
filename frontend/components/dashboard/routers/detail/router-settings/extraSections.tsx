"use client";
import { isPublicSite, safeLoginName } from "@/lib/loginName";

// Router settings: Bandwidth & Queue, Hotspot & PPPoE, the Advanced inner tabs, and Wi-Fi quick setup.

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { useState, type ReactNode } from "react";
import { Activity, AlertTriangle, Map as MapIcon, Plus, Settings, ShieldCheck, Terminal, Trash2, Lock, Undo2, Zap } from "lucide-react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AdvancedTab } from "@/components/dashboard/routers/detail/AdvancedTab";

import { Card, Field, Note, Select, Switch, Text, Tick, inputClass } from "./formParts";
import { KINDS, newId, type ExtraSettings, type FieldSpec, type Item, type ItemKind } from "./advancedScript";
import { HOTSPOT_BRIDGE, HOTSPOT_POOL, LAN_BRIDGE, portChoices } from "./settingsScript";

type ItemsProps = { items: Item[]; setItems: (next: Item[]) => void };
type ExtrasProps = { x: ExtraSettings; setX: (patch: Partial<ExtraSettings>) => void; errors: Record<string, string> };

// ---------- a list the owner adds to ----------

function initialValues(fields: FieldSpec[]) {
  return Object.fromEntries(fields.map((f) => [f.key, f.initial ?? ""]));
}

export function ItemListCard({
  kind,
  items,
  setItems,
  interfaces,
  intro,
}: ItemsProps & { kind: ItemKind; interfaces?: string[]; intro?: ReactNode }) {
  const spec = KINDS[kind];
  const [form, setForm] = useState<Record<string, string>>(() => initialValues(spec.fields));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mine = items.filter((i) => i.kind === kind);

  function add() {
    const missing = Object.fromEntries(spec.fields.filter((f) => f.required && !(form[f.key] ?? "").trim()).map((f) => [f.key, `${f.label} is needed.`]));
    const found = { ...spec.check(form), ...missing };
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setItems([...items, { id: newId(), kind, state: "pending", f: { ...form } }]);
    setForm(initialValues(spec.fields));
  }

  function remove(item: Item) {
    // Not sent yet: just drop it. Already on the router: take it off on the next Apply.
    setItems(item.state === "pending" ? items.filter((i) => i.id !== item.id) : items.map((i) => (i.id === item.id ? { ...i, state: i.state === "remove" ? "sent" : "remove" } : i)));
  }

  const visible = spec.fields.filter((f) => !f.showIf || form[f.showIf.key] === f.showIf.value);
  return (
    <Card title={spec.title} help={spec.help}>
      {intro}
      <div className="rounded-xl bg-soft-2 p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {visible.map((f) => (
            <div key={f.key} className={f.wide ? "sm:col-span-2" : ""}>
              {f.type === "tick" ? (
                <div className="pt-7">
                  <Tick checked={form[f.key] === "yes"} onChange={(v) => setForm({ ...form, [f.key]: v ? "yes" : "no" })} label={f.label} help={f.help} />
                </div>
              ) : (
                <Field label={`${f.label}${f.required ? " *" : ""}`} help={f.help} hint={f.hint} error={errors[f.key]}>
                  {f.type === "select" ? (
                    <Select
                      value={form[f.key] ?? ""}
                      onChange={(v) => setForm({ ...form, [f.key]: v })}
                      options={f.options ?? [{ value: "", label: f.placeholder ?? "Select" }, ...(interfaces ?? []).map((i) => ({ value: i, label: i }))]}
                    />
                  ) : (
                    <Text type={f.type === "password" ? "password" : "text"} testId={`item-${kind}-${f.key}`} value={form[f.key] ?? ""} onChange={(v) => setForm({ ...form, [f.key]: v })} placeholder={f.placeholder} />
                  )}
                </Field>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            data-testid={`item-${kind}-clear`}
            onClick={() => {
              setForm(initialValues(spec.fields));
              setErrors({});
            }}
            className="rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-surface"
          >
            Clear
          </button>
          <button type="button" data-testid={`item-${kind}-add`} onClick={add} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover">
            <Plus size={15} /> {spec.addLabel}
          </button>
        </div>
      </div>

      {mine.length > 0 && (
        <div className="overflow-x-auto">
          <p className="mb-2 text-sm font-bold text-ink">Added from HotspotPro ({mine.length})</p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-soft-2 text-xs text-ink-2">
                {spec.columns.map((c) => (
                  <th key={c.key} className="px-3 py-2 font-semibold">
                    {c.label}
                  </th>
                ))}
                <th className="px-3 py-2 font-semibold">Comment</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {mine.map((item) => (
                <tr key={item.id} className={`border-b border-line-soft ${item.state === "remove" ? "text-faint line-through" : "text-ink"}`}>
                  {spec.columns.map((c) => (
                    <td key={c.key} className="px-3 py-2">
                      {item.f[c.key] || "-"}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-muted">{item.f.comment || "-"}</td>
                  <td className="px-3 py-2 text-xs font-semibold no-underline">
                    {item.state === "pending" ? <span className="text-[#92400e]">Not saved yet</span> : item.state === "remove" ? <span className="text-[#b91c1c]">Removed when you save</span> : <span className="text-[#15803d]">On the router</span>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" aria-label={item.state === "remove" ? "Keep" : "Remove"} onClick={() => remove(item)} className="rounded-lg p-1.5 text-[#b91c1c] hover:bg-[#fef2f2]">
                      {item.state === "remove" ? <Undo2 size={15} /> : <Trash2 size={15} />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------- Bandwidth & Queue ----------

export function BandwidthQueue({ items, setItems }: ItemsProps) {
  const [type, setType] = useState<"simple-queue" | "queue-tree" | "pcq">("simple-queue");
  const labels = { "simple-queue": "Simple Queue", "queue-tree": "Queue Tree", pcq: "PCQ" } as const;
  return (
    <div className="space-y-5">
      <Card title="Queue type" help="How the speed limit is built on the router.">
        <div className="flex flex-wrap gap-5 text-sm">
          {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
            <label key={k} className="inline-flex cursor-pointer items-center gap-2">
              <input type="radio" checked={type === k} onChange={() => setType(k)} className="accent-focus" />
              {labels[k]}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">
          Customers&apos; speeds come from their package automatically. Use these for extra limits, such as the office network or one heavy device.
        </p>
      </Card>
      <ItemListCard key={type} kind={type} items={items} setItems={setItems} />
    </div>
  );
}

// ---------- Hotspot & PPPoE ----------

export function HotspotPppoe({ router, x, setX, errors }: ExtrasProps & { router: RouterInfo }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const [type, setType] = useState<"hotspot" | "pppoe">("hotspot");
  const [dnsName, setDnsName] = useState(router.dnsName ?? "");
  const hotspotOn = router.hotspotEnabled !== false;
  const pppoeOn = router.pppoeEnabled === true;
  return (
    <div className="space-y-5">
      <Card title="Hotspot & PPPoE services">
        <p className="-mt-2 text-sm text-muted">Turn Hotspot and PPPoE on or off. This saves straight away and reaches the router on its next check-in (no need to press Save settings).</p>
        <div className="flex flex-wrap gap-8">
          <Switch
            testId="rs-hotspot-on"
            checked={hotspotOn}
            label="Enable Hotspot"
            onChange={async (v) => {
              if (!v && !(await askConfirm("Turn the hotspot OFF on this router?\n\nNobody will get the login page and vouchers will not be checked until you turn it back on.", "Turn it off"))) return;
              updateRouterDetails(router.ip, { hotspotEnabled: v });
              showToast(v ? "Hotspot turned on." : "Hotspot turned off.");
            }}
          />
          <Switch
            testId="rs-pppoe-on"
            checked={pppoeOn}
            label="Enable PPPoE"
            onChange={async (v) => {
              if (!v && !(await askConfirm("Turn PPPoE OFF on this router?\n\nEvery PPPoE customer will be disconnected.", "Turn it off"))) return;
              updateRouterDetails(router.ip, { pppoeEnabled: v });
              showToast(v ? "PPPoE turned on." : "PPPoE turned off.");
            }}
          />
        </div>
        {!hotspotOn && <Note tone="warn">With the hotspot off, nobody gets the login page and vouchers are not checked.</Note>}
      </Card>

      <Card title="Configuration type">
        <div className="flex gap-5 text-sm">
          {(["hotspot", "pppoe"] as const).map((k) => (
            <label key={k} className="inline-flex cursor-pointer items-center gap-2">
              <input type="radio" checked={type === k} onChange={() => setType(k)} className="accent-focus" />
              {k === "hotspot" ? "Hotspot" : "PPPoE"}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">
          {type === "hotspot" ? "Hotspot gives customers the login page (captive portal). Set the server and profile below." : "PPPoE gives each customer a username and password on their own router or dialler."}
        </p>
      </Card>

      {type === "hotspot" ? (
        <>
          <Card title="Hotspot server configuration" help="HotspotPro creates and keeps this server. Names are fixed so check-ins keep working.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Server name">
                <Text value="hotspotpro" disabled />
              </Field>
              <Field label="Interface">
                <Text value={HOTSPOT_BRIDGE} disabled />
              </Field>
              <Field label="Address pool">
                <Text value={HOTSPOT_POOL} disabled />
              </Field>
              <Field label="Profile">
                <Text value="hotspotpro" disabled />
              </Field>
              <Field label="Addresses per MAC" help="How many addresses one phone may hold at once. 1 stops one voucher being shared through tricks." error={errors.addressesPerMac} hint="Reprovision puts this back to 1.">
                <Text testId="rs-addr-per-mac" value={x.addressesPerMac} onChange={(v) => setX({ addressesPerMac: v })} />
              </Field>
            </div>
          </Card>
          <Card title="Hotspot profile configuration">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Profile name">
                <Text value="hotspotpro" disabled />
              </Field>
              <Field label="Hotspot address" hint="The router's address on the hotspot bridge (Basic Network → Bridge IP).">
                <Text value={router.hotspotGatewayIp || "-"} disabled />
              </Field>
              <Field label="DNS name" help="The name customers see in the address bar on the login page, like wifi.login. Not a website name like shop.com: phones would look for the real website." hint={isPublicSite(dnsName) ? `${dnsName.trim()} can be a real website, so the router uses ${safeLoginName(dnsName)}.` : "Saved straight away, then sent to the router."}>
                <div className="flex gap-2">
                  <input value={dnsName} onChange={(e) => setDnsName(e.target.value)} placeholder="login.wifi" className={inputClass} />
                  <button
                    type="button"
                    onClick={() => {
                      const name = dnsName.trim().toLowerCase();
                      if (name && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(name)) {
                        showToast("Use a name like wifi.login or hotspot.mybusiness.com.");
                        return;
                      }
                      updateRouterDetails(router.ip, { dnsName: safeLoginName(name) });
                      setDnsName(safeLoginName(name));
                      showToast("DNS name saved. The router picks it up on its next check-in.");
                    }}
                    className="shrink-0 rounded-xl border border-focus px-3 text-sm font-bold text-ink hover:bg-soft-2"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    data-testid="dns-cancel"
                    disabled={dnsName === (router.dnsName ?? "")}
                    onClick={() => setDnsName(router.dnsName ?? "")}
                    className="shrink-0 rounded-xl border border-line-strong px-3 text-sm font-semibold text-ink-2 hover:bg-soft-2 disabled:opacity-40"
                  >
                    Cancel
                  </button>
                </div>
              </Field>
              <Field label="HTML directory" hint="HotspotPro uploads your captive portal pages here.">
                <Text value="hotspot" disabled />
              </Field>
            </div>
          </Card>
        </>
      ) : (
        <Card title="PPPoE server configuration" help="HotspotPro's PPPoE server on the hotspot bridge.">
          {!pppoeOn && <Note tone="warn">PPPoE is off. Turn it on above first; these settings apply once the server exists.</Note>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Service name">
              <Text value="hotspotpro" disabled />
            </Field>
            <Field label="Interface">
              <Text value={HOTSPOT_BRIDGE} disabled />
            </Field>
            <Field label="Max MTU" error={errors.pppoeMtu}>
              <Text value={x.pppoeMtu} onChange={(v) => setX({ pppoeMtu: v })} />
            </Field>
            <Field label="Max MRU" error={errors.pppoeMru}>
              <Text value={x.pppoeMru} onChange={(v) => setX({ pppoeMru: v })} />
            </Field>
            <Field label="Keepalive timeout (seconds)" error={errors.pppoeKeepalive}>
              <Text value={x.pppoeKeepalive} onChange={(v) => setX({ pppoeKeepalive: v })} />
            </Field>
          </div>
          <Field label="Authentication" error={errors.pppoeAuth}>
            <div className="flex flex-wrap gap-5">
              {["pap", "chap", "mschap1", "mschap2"].map((a) => (
                <Tick key={a} checked={x.pppoeAuth.includes(a)} onChange={(v) => setX({ pppoeAuth: v ? [...x.pppoeAuth, a] : x.pppoeAuth.filter((y) => y !== a) })} label={a.toUpperCase()} />
              ))}
            </div>
          </Field>
          <Tick checked={x.pppoeOneSession} onChange={(v) => setX({ pppoeOneSession: v })} label="One session per host" help="A device can only be logged in once." />
        </Card>
      )}
    </div>
  );
}

// ---------- Advanced (inner tabs) ----------

const INNER = [
  { id: "fw", label: "Firewall Advanced", icon: Lock },
  { id: "routes", label: "Static Routes", icon: MapIcon },
  { id: "system", label: "System Admin", icon: Settings },
  { id: "vpn", label: "VPN Servers", icon: ShieldCheck },
  { id: "queues", label: "Queue Advanced", icon: Activity },
  { id: "commands", label: "Commands", icon: Terminal },
] as const;
export type InnerTab = (typeof INNER)[number]["id"];

export function AdvancedArea({
  router,
  inner,
  setInner,
  items,
  setItems,
  x,
  setX,
  errors,
}: ItemsProps & ExtrasProps & { router: RouterInfo; inner: InnerTab; setInner: (t: InnerTab) => void }) {
  const { hotspotPolicySettings, updateHotspotPolicySettings, showToast, updateRouterDetails } = useDashboard();
  const interfaces = [...portChoices(router), HOTSPOT_BRIDGE, LAN_BRIDGE];
  const sharingBlocked = hotspotPolicySettings.tetheringProtectionEnabled !== false && hotspotPolicySettings.tetheringAction !== "Log Only";
  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-1 border-b border-line">
        {INNER.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            data-testid={`rs-inner-${id}`}
            onClick={() => setInner(id)}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold ${inner === id ? "border-focus text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      {inner === "fw" && (
        <>
          <Card title="Common firewall rules">
            <Tick
              testId="rs-no-sharing"
              checked={sharingBlocked}
              onChange={async (v) => {
                if (!(await askConfirm(`${v ? "Block" : "Allow"} hotspot sharing on ALL your routers?\n\nThis is your account-wide Tethering protection setting, not just this router.`))) return;
                updateHotspotPolicySettings({ tetheringProtectionEnabled: v, tetheringAction: "Block Connection" });
                showToast(v ? "Hotspot sharing is blocked on every router." : "Hotspot sharing is allowed.");
              }}
              label="Disable hotspot sharing"
              help="Stops a customer sharing their connection from their phone to other people (TTL 1 towards customers)."
            />
            <p className="-mt-2 ml-6 text-xs text-muted">Saved straight away. This is the same setting as Hotspot → Tethering protection and covers all your routers.</p>
            <Tick checked={x.fastTrack} onChange={(v) => setX({ fastTrack: v })} label="Enable FastTrack" help="Speeds up the router by skipping checks on established connections." />
            {x.fastTrack && (
              <Note tone="warn">
                <AlertTriangle size={12} className="mr-1 inline" />
                FastTrack skips queues, so customers&apos; package speed limits stop working for most traffic. Only use it on routers without paying customers.
              </Note>
            )}
          </Card>
          <ItemListCard kind="address" items={items} setItems={setItems} />
          <ItemListCard kind="mangle" items={items} setItems={setItems} />
        </>
      )}

      {inner === "routes" && <ItemListCard kind="route" items={items} setItems={setItems} interfaces={interfaces} intro={<p className="-mt-2 text-sm text-muted">Custom destinations on this router.</p>} />}

      {inner === "system" && (
        <>
          <Card title="System logging" help="Send the router's log to a log server on your network (syslog).">
            <Tick checked={x.remoteLog} onChange={(v) => setX({ remoteLog: v })} label="Enable system logging to a server" />
            {x.remoteLog && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Log server address" error={errors.logServer}>
                  <Text value={x.logServer} onChange={(v) => setX({ logServer: v })} placeholder="192.168.88.10" />
                </Field>
                <Field label="Port" error={errors.logPort}>
                  <Text value={x.logPort} onChange={(v) => setX({ logPort: v })} />
                </Field>
              </div>
            )}
          </Card>
          <ItemListCard kind="scheduler" items={items} setItems={setItems} />
          <Card title="System backup" help="Saves a backup file on the router every day, so you can restore after a bad change.">
            <Tick
              testId="rs-auto-backup"
              checked={router.autoBackup !== false}
              onChange={(v) => {
                updateRouterDetails(router.ip, { autoBackup: v });
                showToast(v ? "Daily backup is on. The router sets it up on its next check-in." : "Daily backup turned off.");
              }}
              label="Back up this router every day (recommended)"
            />
            {router.autoBackup !== false && (
              <Field label="Backup time" hint="Saved as hotspotpro-auto.backup in the router's Files, in your country's time. Saved straight away.">
                <select
                  value={router.backupTime ?? "02:00"}
                  onChange={(e) => {
                    updateRouterDetails(router.ip, { backupTime: e.target.value });
                    showToast(`Daily backup at ${e.target.value}.`);
                  }}
                  className={inputClass}
                >
                  {Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </Card>
        </>
      )}

      {inner === "vpn" && (
        <>
          <Card title="VPN network" help="Addresses handed to people who connect to the VPN.">
            <Field label="VPN gateway address" error={errors.vpnNetwork}>
              <Text value={x.vpnNetwork} onChange={(v) => setX({ vpnNetwork: v })} />
            </Field>
          </Card>
          {(
            [
              ["pptp", "PPTP server", "Old and weak encryption. Only for old devices."],
              ["l2tp", "L2TP server", "Works on most phones and computers. Turn on IPsec below to encrypt it."],
              ["sstp", "SSTP server", "VPN over HTTPS. Needs a certificate on the router (System → Certificates)."],
              ["ovpn", "OpenVPN server", "Needs a certificate on the router (System → Certificates)."],
            ] as const
          ).map(([key, title, help]) => (
            <Card key={key} title={title} help={help}>
              <Tick checked={x[key]} onChange={(v) => setX({ [key]: v } as Partial<ExtraSettings>)} label={`Enable ${title}`} help={help} />
            </Card>
          ))}
          <Card title="IPsec" help="Encrypts the L2TP VPN with a shared secret.">
            <Tick checked={x.ipsec} onChange={(v) => setX({ ipsec: v })} label="Enable IPsec" />
            {errors.ipsec && <p className="text-xs font-semibold text-[#b91c1c]">{errors.ipsec}</p>}
            {x.ipsec && (
              <Field label="IPsec shared secret" error={errors.ipsecSecret} hint="People type this on their device with their VPN login. Leave empty to keep the one already on the router.">
                <Text type="password" value={x.ipsecSecret} onChange={(v) => setX({ ipsecSecret: v })} />
              </Field>
            )}
          </Card>
          <ItemListCard kind="ppp-secret" items={items} setItems={setItems} />
        </>
      )}

      {inner === "queues" && (
        <>
          <ItemListCard kind="queue-tree" items={items} setItems={setItems} />
          <ItemListCard kind="pcq" items={items} setItems={setItems} />
        </>
      )}

      {inner === "commands" && <AdvancedTab router={router} />}
    </div>
  );
}

// ---------- Wi-Fi quick setup ----------

function passphrase() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export function WifiQuickSetup({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const [pending, setPending] = useState<string | null>(null);
  const ssid = router.wifiSsid || router.name;
  return (
    <Card title="Quick setup">
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">One click turns the Wi-Fi on with a strong random password (WPA2/WPA3).</p>
        <button type="button" data-testid="rs-secure-wifi" onClick={() => setPending(passphrase())} className="inline-flex items-center gap-2 rounded-xl bg-[#15803d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#166534]">
          <Zap size={15} /> Configure secure Wi-Fi for me
        </button>
      </div>
      {pending && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-xl">
            <p className="flex items-center gap-2 text-base font-bold text-ink">
              <AlertTriangle size={18} className="text-[#c2410c]" /> Configure secure Wi-Fi
            </p>
            <div className="mt-3 rounded-xl border border-[#fed7aa] bg-[#fff7ed] p-3 text-sm text-ink">
              Wi-Fi name: <b>{ssid}</b>
              <br />
              Password: <b data-testid="rs-secure-wifi-pass">{pending}</b>
              <br />
              <span className="text-xs text-muted">Write the password down. Customers will need it to join the Wi-Fi before the login page.</span>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setPending(null)} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2">
                Cancel
              </button>
              <button
                type="button"
                data-testid="rs-secure-wifi-apply"
                onClick={() => {
                  updateRouterDetails(router.ip, { wifiEnabled: true, wifiPassword: pending });
                  showToast("Secure Wi-Fi saved. The router applies it on its next check-in.");
                  setPending(null);
                }}
                className="rounded-xl bg-[#c2410c] px-4 py-2 text-sm font-bold text-white"
              >
                Apply secure Wi-Fi
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

// ---------- Cudy access points ----------

const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

export function CudyApsCard({ router }: { router: RouterInfo }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const on = router.cudyAps?.enabled === true;
  const [macs, setMacs] = useState((router.cudyAps?.macs ?? []).join("\n"));
  const [error, setError] = useState("");
  const parsed = macs
    .split(/[\s,;]+/)
    .map((m) => m.trim().toUpperCase().replace(/-/g, ":"))
    .filter(Boolean);

  function save(enabled: boolean) {
    const bad = parsed.filter((m) => !MAC.test(m));
    if (bad.length) {
      setError(`Not a MAC address: ${bad.slice(0, 3).join(", ")}. Use the form AA:BB:CC:DD:EE:FF.`);
      return;
    }
    setError("");
    updateRouterDetails(router.ip, { cudyAps: { enabled, macs: parsed } });
    showToast(enabled ? "Access points are kept online. The router applies this on its next check-in." : "Access point bypass turned off.");
  }

  return (
    <section data-testid="cudy-card" className="rounded-2xl border border-[#c7d2fe] bg-[#eef2ff] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="flex items-center gap-2 text-base font-bold text-ink">
            Use Cudy access points?
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${on ? "bg-primary text-on-primary" : "border border-[#c7d2fe] bg-surface text-ink-2"}`}>{on ? "On" : "Off"}</span>
          </p>
          <p className="mt-1 text-sm text-ink-2">
            Turn this on if this router has Cudy APs. After a power cut they stay bypassed by MAC, so they reconnect by themselves and customers still get the login page.
            Saved straight away (no Save needed).
          </p>
        </div>
        <Switch testId="cudy-switch" checked={on} label="" onChange={(v) => save(v)} />
      </div>
      {on && (
        <div className="mt-4">
          <Field
            label="AP MAC addresses (optional)"
            help="Cudy APs that show their name on DHCP are found by themselves. List any others here, one per line."
            error={error}
            hint="Found by name automatically: any device on DHCP whose name contains “cudy”."
          >
            <textarea
              data-testid="cudy-macs"
              value={macs}
              onChange={(e) => setMacs(e.target.value)}
              rows={3}
              placeholder={"80:AF:CA:12:34:56\n80:AF:CA:12:34:57"}
              className={`${inputClass} font-mono`}
            />
          </Field>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              data-testid="cudy-cancel"
              onClick={() => {
                setMacs((router.cudyAps?.macs ?? []).join("\n"));
                setError("");
              }}
              className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-surface"
            >
              Cancel
            </button>
            <button type="button" onClick={() => save(true)} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover">
              Save AP list
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
