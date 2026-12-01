// Router settings: the lists the owner builds up (queues, routes, address lists, mangle rules, scheduler
// entries, VPN logins) and the single switches on the Bandwidth, Hotspot & PPPoE and Advanced tabs.
// Each list item is tagged on the router with "HP:<id>" in its comment, so it can be removed again later.

export type ItemKind = "simple-queue" | "queue-tree" | "pcq" | "route" | "address" | "mangle" | "scheduler" | "ppp-secret";
export type ItemState = "pending" | "sent" | "remove";
export type Item = { id: string; kind: ItemKind; state: ItemState; f: Record<string, string> };

export type FieldSpec = {
  key: string;
  label: string;
  help?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  type?: "text" | "select" | "tick" | "password";
  options?: { value: string; label: string }[];
  initial?: string;
  /** Shown only when another field has this value. */
  showIf?: { key: string; value: string };
  wide?: boolean;
};

export type KindSpec = {
  title: string;
  help: string;
  addLabel: string;
  fields: FieldSpec[];
  /** Columns in the list of added items. */
  columns: { key: string; label: string }[];
  check: (f: Record<string, string>) => Record<string, string>;
  add: (f: Record<string, string>, tag: string) => string;
  remove: (item: Item, tag: string) => string;
};

// ---------- checks ----------

const IP = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const CIDR = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}(\/([0-9]|[12]\d|3[0-2]))?$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,40}$/;
const IFACE = /^[A-Za-z][A-Za-z0-9._-]{0,40}$/;
const RATE = /^(0|\d{1,7}(\.\d{1,2})?[kKMG]?)$/;
const DURATION = /^\d{1,6}(ms|s|m|h|d|w)?$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
const TTL = /^(set|increment|decrement):\d{1,3}$/;
const SAFE_TEXT = /^[^"\\$`;{}\n\r]*$/;

const words = (text: string) => text.replace(/["\\$`;{}\n\r]/g, "").trim().slice(0, 80);
const comment = (tag: string, text: string) => `comment="${tag}${text ? ` ${words(text)}` : ""}"`;
const byTag = (path: string, tag: string) => `${path} remove [find where comment~"${tag}"]`;
/** RouterOS string: escape what a double-quoted string treats specially. */
const quote = (text: string) => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;

function need(out: Record<string, string>, f: Record<string, string>, key: string, ok: boolean, message: string) {
  if (!ok) out[key] = message;
  return out;
}

const commentField: FieldSpec = { key: "comment", label: "Comment", placeholder: "Optional comment", help: "A note for yourself. It shows in WinBox too." };

// ---------- the list kinds ----------

const priority: FieldSpec = { key: "priority", label: "Priority (1-8)", hint: "8 = lowest priority, 1 = highest. Leave empty for 8.", help: "Which queue gets bandwidth first when the line is full." };

export const KINDS: Record<ItemKind, KindSpec> = {
  "simple-queue": {
    title: "Simple Queue configuration",
    help: "A speed limit for one device or a whole network.",
    addLabel: "Add Simple Queue",
    fields: [
      { key: "name", label: "Queue name", placeholder: "office-limit", required: true, help: "A short name for this limit." },
      { key: "target", label: "Target (IP or subnet)", placeholder: "10.90.0.211/32", required: true, help: "The device (/32) or network the limit applies to." },
      { key: "down", label: "Max download limit", placeholder: "10M", hint: "Number + unit (K, M, G). Example: 10M, 1G, 500K. 0 = no limit.", initial: "0" },
      { key: "up", label: "Max upload limit", placeholder: "5M", hint: "Number + unit (K, M, G). Example: 5M, 500M, 1G. 0 = no limit.", initial: "0" },
      priority,
      { key: "parent", label: "Parent queue", placeholder: "none", initial: "none", help: "Put this queue under another simple queue to share its limit." },
      commentField,
      { key: "enabled", label: "Enable queue", type: "tick", initial: "yes" },
      { key: "burst", label: "Enable burst", type: "tick", initial: "no", help: "Lets the speed go above the limit for a short time, so pages open fast." },
      { key: "burstDown", label: "Burst download limit", initial: "0", showIf: { key: "burst", value: "yes" } },
      { key: "burstUp", label: "Burst upload limit", initial: "0", showIf: { key: "burst", value: "yes" } },
      { key: "burstThreshold", label: "Burst threshold (upload/download)", initial: "0/0", showIf: { key: "burst", value: "yes" }, help: "Burst is allowed while the average speed is under this." },
      { key: "burstTime", label: "Burst time (upload/download)", initial: "0s/0s", hint: "Time + unit (s, m, h). Example: 15s/15s.", showIf: { key: "burst", value: "yes" } },
    ],
    columns: [
      { key: "name", label: "Name" },
      { key: "target", label: "Target" },
      { key: "down", label: "Download" },
      { key: "up", label: "Upload" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "name", NAME.test(f.name ?? ""), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "target", CIDR.test(f.target ?? ""), "An address like 10.90.0.211/32 or 10.90.0.0/23.");
      need(out, f, "down", RATE.test(f.down || "0"), "Like 10M, 500K or 1G.");
      need(out, f, "up", RATE.test(f.up || "0"), "Like 5M, 500K or 1G.");
      if (f.priority) need(out, f, "priority", /^[1-8]$/.test(f.priority), "A number from 1 to 8.");
      if (f.parent && f.parent !== "none") need(out, f, "parent", NAME.test(f.parent), "The name of another simple queue, or none.");
      need(out, f, "comment", SAFE_TEXT.test(f.comment ?? ""), "No quotes, $, ; or braces.");
      if (f.burst === "yes") {
        need(out, f, "burstDown", RATE.test(f.burstDown || "0"), "Like 20M.");
        need(out, f, "burstUp", RATE.test(f.burstUp || "0"), "Like 10M.");
        need(out, f, "burstThreshold", /^[0-9.kKMG]+\/[0-9.kKMG]+$/.test(f.burstThreshold || "0/0"), "Upload/download, like 4M/8M.");
        need(out, f, "burstTime", /^\d+[smh]?\/\d+[smh]?$/.test(f.burstTime || "0s/0s"), "Upload/download, like 15s/15s.");
      }
      return out;
    },
    add: (f, tag) => {
      const p = f.priority || "8";
      const burst = f.burst === "yes" ? ` burst-limit=${f.burstUp || 0}/${f.burstDown || 0} burst-threshold=${f.burstThreshold || "0/0"} burst-time=${f.burstTime || "0s/0s"}` : "";
      const parent = f.parent && f.parent !== "none" ? ` parent=${f.parent}` : "";
      return `/queue simple add name=${f.name} target=${f.target} max-limit=${f.up || 0}/${f.down || 0} priority=${p}/${p}${parent}${burst} disabled=${f.enabled === "no" ? "yes" : "no"} ${comment(tag, f.comment)}`;
    },
    remove: (_item, tag) => byTag("/queue simple", tag),
  },
  "queue-tree": {
    title: "Queue Tree",
    help: "Limits traffic that a mangle rule has marked (Firewall Advanced → Mangle rules, action Mark packet).",
    addLabel: "Add Queue Tree",
    fields: [
      { key: "name", label: "Name", placeholder: "upload-queue", required: true },
      { key: "parent", label: "Parent queue", placeholder: "global", initial: "global", help: "global, an interface such as ether1, or another queue tree name." },
      { key: "mark", label: "Packet mark", placeholder: "upload-mark", help: "The packet mark set by a mangle rule." },
      { key: "maxLimit", label: "Max limit (e.g., 10M)", placeholder: "10M", initial: "0" },
      { ...priority, initial: "8" },
      commentField,
    ],
    columns: [
      { key: "name", label: "Name" },
      { key: "parent", label: "Parent" },
      { key: "mark", label: "Packet mark" },
      { key: "maxLimit", label: "Max limit" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "name", NAME.test(f.name ?? ""), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "parent", IFACE.test(f.parent || "global"), "global, an interface or a queue name.");
      if (f.mark) need(out, f, "mark", NAME.test(f.mark), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "maxLimit", RATE.test(f.maxLimit || "0"), "Like 10M.");
      if (f.priority) need(out, f, "priority", /^[1-8]$/.test(f.priority), "A number from 1 to 8.");
      need(out, f, "comment", SAFE_TEXT.test(f.comment ?? ""), "No quotes, $, ; or braces.");
      return out;
    },
    add: (f, tag) =>
      `/queue tree add name=${f.name} parent=${f.parent || "global"}${f.mark ? ` packet-mark=${f.mark}` : ""} max-limit=${f.maxLimit || 0} priority=${f.priority || 8} ${comment(tag, f.comment)}`,
    remove: (_item, tag) => byTag("/queue tree", tag),
  },
  pcq: {
    title: "PCQ (Per Connection Queue)",
    help: "A queue type that shares a limit equally between every user. Use it as the queue of a simple queue or queue tree.",
    addLabel: "Add PCQ Type",
    fields: [
      { key: "name", label: "Name", placeholder: "pcq-download", required: true },
      {
        key: "classifier",
        label: "Kind",
        type: "select",
        initial: "dst-address",
        options: [
          { value: "dst-address", label: "Destination address (download)" },
          { value: "src-address", label: "Source address (upload)" },
        ],
      },
      { key: "rate", label: "Rate per user (bps)", initial: "0", help: "The most one user can get, like 2M. 0 = share the line equally." },
      { key: "totalLimit", label: "Total limit (KiB)", initial: "2000", help: "Memory for waiting packets across all users." },
      { key: "comment", label: "Comment", placeholder: "Optional comment", help: "Kept in this list only; queue types have no comment on the router." },
    ],
    columns: [
      { key: "name", label: "Name" },
      { key: "classifier", label: "Kind" },
      { key: "rate", label: "Rate per user" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "name", NAME.test(f.name ?? ""), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "rate", RATE.test(f.rate || "0"), "Like 2M, or 0.");
      need(out, f, "totalLimit", /^\d{1,7}$/.test(f.totalLimit || "2000"), "A whole number.");
      return out;
    },
    add: (f) =>
      `:if ([:len [/queue type find where name=${f.name}]] = 0) do={ /queue type add name=${f.name} kind=pcq pcq-classifier=${f.classifier || "dst-address"} pcq-rate=${f.rate || 0} pcq-total-limit=${f.totalLimit || 2000}KiB } else={ /queue type set [find where name=${f.name}] pcq-classifier=${f.classifier || "dst-address"} pcq-rate=${f.rate || 0} pcq-total-limit=${f.totalLimit || 2000}KiB }`,
    remove: (item) => `/queue type remove [find where name=${item.f.name}]`,
  },
  route: {
    title: "Add static route",
    help: "Send traffic for a network a different way, for example to a second building or a VPN.",
    addLabel: "Add Route",
    fields: [
      { key: "dst", label: "Destination address", placeholder: "192.168.2.0/24", required: true },
      { key: "gateway", label: "Gateway", placeholder: "192.168.1.1", help: "The next router's address. Leave empty to send out of an interface instead." },
      { key: "iface", label: "Interface", placeholder: "Select interface", type: "select" },
      { key: "distance", label: "Distance", initial: "1", help: "Lower wins when two routes go to the same place." },
      commentField,
    ],
    columns: [
      { key: "dst", label: "Destination" },
      { key: "gateway", label: "Gateway" },
      { key: "iface", label: "Interface" },
      { key: "distance", label: "Distance" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "dst", CIDR.test(f.dst ?? ""), "A network like 192.168.2.0/24.");
      if (f.gateway) need(out, f, "gateway", IP.test(f.gateway), "An address like 192.168.1.1.");
      if (!f.gateway && !f.iface) out.gateway = "Give a gateway or pick an interface.";
      need(out, f, "distance", /^\d{1,3}$/.test(f.distance || "1") && Number(f.distance || 1) >= 1 && Number(f.distance || 1) <= 255, "A number from 1 to 255.");
      if (f.dst === "0.0.0.0/0") out.dst = "The default route is set on Basic Network (WAN). Use a specific network here.";
      need(out, f, "comment", SAFE_TEXT.test(f.comment ?? ""), "No quotes, $, ; or braces.");
      return out;
    },
    add: (f, tag) => {
      const gateway = f.gateway && f.iface ? `${f.gateway}%${f.iface}` : f.gateway || f.iface;
      return `/ip route add dst-address=${f.dst} gateway=${gateway} distance=${f.distance || 1} ${comment(tag, f.comment)}`;
    },
    remove: (_item, tag) => byTag("/ip route", tag),
  },
  address: {
    title: "Address lists",
    help: "Named groups of addresses that firewall rules can use, such as blocked-ips.",
    addLabel: "Add",
    fields: [
      { key: "list", label: "List name", placeholder: "blocked-ips", required: true },
      { key: "address", label: "IP address/subnet", placeholder: "192.168.1.100 or 192.168.1.0/24", required: true },
    ],
    columns: [
      { key: "list", label: "List" },
      { key: "address", label: "Address" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "list", NAME.test(f.list ?? ""), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "address", CIDR.test(f.address ?? ""), "An address like 192.168.1.100 or 192.168.1.0/24.");
      return out;
    },
    add: (f, tag) => `/ip firewall address-list add list=${f.list} address=${f.address} ${comment(tag, "")}`,
    remove: (_item, tag) => byTag("/ip firewall address-list", tag),
  },
  mangle: {
    title: "Mangle rules",
    help: "Change or mark traffic as it passes: change TTL, or mark packets for a queue tree.",
    addLabel: "Add Rule",
    fields: [
      {
        key: "chain",
        label: "Chain",
        type: "select",
        initial: "prerouting",
        options: ["prerouting", "postrouting", "forward", "input", "output"].map((c) => ({ value: c, label: c.toUpperCase() })),
      },
      {
        key: "action",
        label: "Action",
        type: "select",
        initial: "change-ttl",
        options: [
          { value: "change-ttl", label: "Change TTL" },
          { value: "mark-packet", label: "Mark packet" },
          { value: "mark-connection", label: "Mark connection" },
          { value: "mark-routing", label: "Mark routing" },
        ],
      },
      { key: "iface", label: "Interface", placeholder: "hotspotpro-bridge", help: "In-interface for prerouting, forward and input; out-interface for postrouting and output. Empty = all." },
      commentField,
      { key: "value", label: "New TTL or mark", initial: "increment:1", help: "For Change TTL: set:1, increment:1 or decrement:1. For a mark: the mark name, like upload-mark." },
    ],
    columns: [
      { key: "chain", label: "Chain" },
      { key: "action", label: "Action" },
      { key: "iface", label: "Interface" },
      { key: "value", label: "Value" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      if (f.iface) need(out, f, "iface", IFACE.test(f.iface), "An interface name like hotspotpro-bridge or ether1.");
      if ((f.action || "change-ttl") === "change-ttl") need(out, f, "value", TTL.test(f.value ?? ""), "Like set:1, increment:1 or decrement:1.");
      else need(out, f, "value", NAME.test(f.value ?? ""), "A mark name like upload-mark.");
      need(out, f, "comment", SAFE_TEXT.test(f.comment ?? ""), "No quotes, $, ; or braces.");
      return out;
    },
    add: (f, tag) => {
      const chain = f.chain || "prerouting";
      const outSide = chain === "postrouting" || chain === "output";
      const iface = f.iface ? ` ${outSide ? "out" : "in"}-interface=${f.iface}` : "";
      const action = f.action || "change-ttl";
      const value =
        action === "change-ttl" ? `new-ttl=${f.value}` : action === "mark-packet" ? `new-packet-mark=${f.value}` : action === "mark-connection" ? `new-connection-mark=${f.value}` : `new-routing-mark=${f.value}`;
      return `/ip firewall mangle add chain=${chain}${iface} action=${action} ${value} passthrough=yes ${comment(tag, f.comment)}`;
    },
    remove: (_item, tag) => byTag("/ip firewall mangle", tag),
  },
  scheduler: {
    title: "System Scheduler",
    help: "Run a RouterOS command on a timer, such as a nightly backup or reboot.",
    addLabel: "Add Scheduler Entry",
    fields: [
      { key: "name", label: "Name", placeholder: "daily-backup", required: true },
      { key: "start", label: "Start time (HH:MM:SS)", placeholder: "02:00:00", initial: "02:00:00" },
      { key: "interval", label: "Interval (e.g., 1d, 1h, 30m)", placeholder: "1d", initial: "1d" },
      { key: "script", label: "On-event script", placeholder: "/system backup save", required: true, help: "The command to run." },
      { ...commentField, wide: true },
    ],
    columns: [
      { key: "name", label: "Name" },
      { key: "start", label: "Start" },
      { key: "interval", label: "Interval" },
      { key: "script", label: "Runs" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "name", NAME.test(f.name ?? ""), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "start", TIME.test(f.start || "00:00:00"), "A time like 02:00:00.");
      need(out, f, "interval", DURATION.test(f.interval || "0"), "Like 1d, 1h or 30m.");
      need(out, f, "script", !!(f.script ?? "").trim() && (f.script ?? "").length <= 500 && !/[\n\r]/.test(f.script ?? ""), "One command line, up to 500 characters.");
      if (/reset-configuration|\/system\s+reset/i.test(f.script ?? "")) out.script = "A reset on a timer would wipe the router. Not allowed here.";
      need(out, f, "comment", SAFE_TEXT.test(f.comment ?? ""), "No quotes, $, ; or braces.");
      return out;
    },
    add: (f, tag) =>
      `/system scheduler remove [find where name=${f.name}]; /system scheduler add name=${f.name} start-time=${f.start || "00:00:00"} interval=${f.interval || "1d"} on-event=${quote(f.script.trim())} ${comment(tag, f.comment)}`,
    remove: (_item, tag) => byTag("/system scheduler", tag),
  },
  "ppp-secret": {
    title: "VPN logins",
    help: "Usernames and passwords for people who connect to the VPN servers above.",
    addLabel: "Add VPN login",
    fields: [
      { key: "name", label: "Username", placeholder: "office-laptop", required: true },
      { key: "password", label: "Password", type: "password", required: true },
      {
        key: "service",
        label: "Service",
        type: "select",
        initial: "any",
        options: ["any", "pptp", "l2tp", "sstp", "ovpn"].map((s) => ({ value: s, label: s === "any" ? "Any VPN" : s.toUpperCase() })),
      },
      { key: "remote", label: "Address for this login", placeholder: "10.10.10.2", help: "The address the person gets on the VPN. Leave empty to use the profile's." },
    ],
    columns: [
      { key: "name", label: "Username" },
      { key: "service", label: "Service" },
      { key: "remote", label: "Address" },
    ],
    check: (f) => {
      const out: Record<string, string> = {};
      need(out, f, "name", NAME.test(f.name ?? ""), "Letters, numbers, dot, dash or underscore.");
      need(out, f, "password", (f.password ?? "").length >= 6 && SAFE_TEXT.test(f.password ?? "") && !/\s/.test(f.password ?? ""), "At least 6 characters, no spaces, quotes, $, ; or braces.");
      if (f.remote) need(out, f, "remote", IP.test(f.remote), "An address like 10.10.10.2.");
      return out;
    },
    add: (f, tag) =>
      `/ppp secret remove [find where name=${f.name} and comment~"HP:"]; /ppp secret add name=${f.name} password="${f.password}" service=${f.service || "any"} profile=hotspotpro-vpn${f.remote ? ` remote-address=${f.remote}` : ""} ${comment(tag, "")}`,
    remove: (_item, tag) => byTag("/ppp secret", tag),
  },
};

export const newId = () => Math.random().toString(36).slice(2, 8);
export const tagOf = (item: Item) => `HP:${item.id}`;

/** RouterOS lines for the given kinds: new items added, removed items taken off. */
export function itemsScript(items: Item[], kinds: ItemKind[]): string[] {
  const lines: string[] = [];
  for (const item of items) {
    if (!kinds.includes(item.kind) || item.state === "sent") continue;
    const spec = KINDS[item.kind];
    const label = `${spec.addLabel.replace(/^Add /, "")} ${item.f.name || item.f.dst || item.f.list || item.f.chain || ""}`.trim();
    const line = item.state === "remove" ? spec.remove(item, tagOf(item)) : spec.add(item.f, tagOf(item));
    const note = `${item.state === "remove" ? "Removed" : "Added"}: ${label}`.replace(/"/g, "");
    lines.push(`:do { ${line}; :put "${note}" } on-error={ :put "Skipped: ${note}" }`);
  }
  return lines;
}

// ---------- single switches ----------

export type ExtraSettings = {
  // Hotspot & PPPoE
  addressesPerMac: string;
  pppoeAuth: string[];
  pppoeOneSession: boolean;
  pppoeMtu: string;
  pppoeMru: string;
  pppoeKeepalive: string;
  // Firewall
  fastTrack: boolean;
  // System admin
  remoteLog: boolean;
  logServer: string;
  logPort: string;
  autoBackup: boolean;
  backupTime: string;
  // VPN
  pptp: boolean;
  l2tp: boolean;
  sstp: boolean;
  ovpn: boolean;
  ipsec: boolean;
  ipsecSecret: string;
  vpnNetwork: string;
};

export const defaultExtras = (): ExtraSettings => ({
  addressesPerMac: "1",
  pppoeAuth: ["pap", "chap", "mschap2"],
  pppoeOneSession: true,
  pppoeMtu: "1480",
  pppoeMru: "1480",
  pppoeKeepalive: "10",
  fastTrack: false,
  remoteLog: false,
  logServer: "",
  logPort: "514",
  autoBackup: false,
  backupTime: "02:00:00",
  pptp: false,
  l2tp: false,
  sstp: false,
  ovpn: false,
  ipsec: false,
  ipsecSecret: "",
  vpnNetwork: "10.10.10.1/24",
});

const wrap = (line: string, note: string) => `:do { ${line}; :put "${note}" } on-error={ :put "Skipped: ${note}" }`;

export function extrasProblems(x: ExtraSettings, section: string, prev: Partial<ExtraSettings> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  if (section === "hotspot") {
    if (!/^[1-9]\d?$/.test(x.addressesPerMac)) out.addressesPerMac = "A number from 1 to 99.";
    if (x.pppoeAuth.length === 0) out.pppoeAuth = "Pick at least one way to log in.";
    for (const key of ["pppoeMtu", "pppoeMru"] as const) if (!/^\d{3,4}$/.test(x[key]) || Number(x[key]) < 576 || Number(x[key]) > 1500) out[key] = "A number from 576 to 1500.";
    if (!/^\d{1,4}$/.test(x.pppoeKeepalive)) out.pppoeKeepalive = "Seconds, like 10.";
  }
  if (section === "system") {
    if (x.remoteLog && !IP.test(x.logServer)) out.logServer = "The log server's address, like 192.168.88.10.";
    if (x.remoteLog && (!/^\d{1,5}$/.test(x.logPort) || Number(x.logPort) > 65535)) out.logPort = "A port from 1 to 65535.";
    if (x.autoBackup && !TIME.test(x.backupTime)) out.backupTime = "A time like 02:00:00.";
  }
  if (section === "vpn") {
    if (x.ipsec && !x.l2tp) out.ipsec = "IPsec here protects the L2TP server. Turn on L2TP too.";
    // The secret is never kept in the browser: needed when IPsec is first turned on, checked when retyped.
    if (x.ipsec && (!prev.ipsec || x.ipsecSecret) && (x.ipsecSecret.length < 8 || !SAFE_TEXT.test(x.ipsecSecret) || /\s/.test(x.ipsecSecret))) out.ipsecSecret = "At least 8 characters, no spaces, quotes, $, ; or braces.";
    if (!/^(10|172|192)\.\d{1,3}\.\d{1,3}\.1\/24$/.test(x.vpnNetwork)) out.vpnNetwork = "A private /24 ending in .1, like 10.10.10.1/24.";
  }
  return out;
}

export function hotspotScript(x: ExtraSettings): string[] {
  return [
    wrap(`/ip hotspot set [find where name=hotspotpro] addresses-per-mac=${x.addressesPerMac}`, `${x.addressesPerMac} address(es) per device`),
    wrap(
      `/interface pppoe-server server set [find where service-name=hotspotpro] authentication=${x.pppoeAuth.join(",")} one-session-per-host=${x.pppoeOneSession ? "yes" : "no"} max-mtu=${x.pppoeMtu} max-mru=${x.pppoeMru} keepalive-timeout=${x.pppoeKeepalive}`,
      "PPPoE server settings saved",
    ),
  ];
}

export function firewallScript(x: ExtraSettings): string[] {
  const off = `/ip firewall filter remove [find where comment~"HotspotPro fasttrack"]`;
  if (!x.fastTrack) return [wrap(off, "FastTrack off")];
  return [
    wrap(
      `${off}; /ip firewall filter add chain=forward action=fasttrack-connection connection-state=established,related comment="HotspotPro fasttrack"; /ip firewall filter add chain=forward action=accept connection-state=established,related comment="HotspotPro fasttrack accept"`,
      "FastTrack on",
    ),
  ];
}

/** Lines only for what was switched here: a setting never turned on from HotspotPro is left as it is on the router. */
export function systemScript(x: ExtraSettings, prev: Partial<ExtraSettings>): string[] {
  const lines: string[] = [];
  if (x.remoteLog) {
    lines.push(
      wrap(
        `/system logging action set [find where name=remote] remote=${x.logServer} remote-port=${x.logPort}; :foreach t in={"info";"warning";"error";"critical"} do={ :if ([:len [/system logging find where action=remote and topics=$t]] = 0) do={ /system logging add action=remote topics=$t } }`,
        `Logs are sent to ${x.logServer}:${x.logPort}`,
      ),
    );
  } else if (prev.remoteLog) {
    lines.push(wrap(`/system logging remove [find where action=remote]`, "Remote logging off"));
  }
  if (x.autoBackup) {
    lines.push(
      wrap(
        `/system scheduler remove [find where name=hotspotpro-backup]; /system scheduler add name=hotspotpro-backup start-time=${x.backupTime} interval=1d on-event="/system backup save name=hotspotpro-auto dont-encrypt=yes" comment="HotspotPro automatic backup"`,
        `Daily backup at ${x.backupTime}`,
      ),
    );
  } else if (prev.autoBackup) {
    lines.push(wrap(`/system scheduler remove [find where name=hotspotpro-backup]`, "Automatic backup off"));
  }
  return lines;
}

export function vpnScript(x: ExtraSettings, prev: Partial<ExtraSettings>): string[] {
  const changed = (key: "pptp" | "l2tp" | "sstp" | "ovpn") => x[key] !== (prev[key] ?? false) || (key === "l2tp" && (x.ipsec !== (prev.ipsec ?? false) || !!x.ipsecSecret));
  const [gw] = x.vpnNetwork.split("/");
  const base = gw.split(".").slice(0, 3).join(".");
  const yn = (b: boolean) => (b ? "yes" : "no");
  const all: [string | null, string][] = [
    [null, wrap(
      `:if ([:len [/ip pool find where name=hotspotpro-vpn-pool]] = 0) do={ /ip pool add name=hotspotpro-vpn-pool ranges=${base}.2-${base}.254 } else={ /ip pool set [find where name=hotspotpro-vpn-pool] ranges=${base}.2-${base}.254 }; :if ([:len [/ppp profile find where name=hotspotpro-vpn]] = 0) do={ /ppp profile add name=hotspotpro-vpn local-address=${gw} remote-address=hotspotpro-vpn-pool dns-server=${gw} } else={ /ppp profile set [find where name=hotspotpro-vpn] local-address=${gw} remote-address=hotspotpro-vpn-pool dns-server=${gw} }`,
      `VPN network ${x.vpnNetwork}`,
    )],
    ["pptp", wrap(`/interface pptp-server server set enabled=${yn(x.pptp)} default-profile=hotspotpro-vpn`, `PPTP server ${x.pptp ? "on" : "off"}`)],
    ["l2tp", wrap(
      `/interface l2tp-server server set enabled=${yn(x.l2tp)} default-profile=hotspotpro-vpn use-ipsec=${x.ipsec ? "required" : "no"}${x.ipsec && x.ipsecSecret ? ` ipsec-secret="${x.ipsecSecret}"` : ""}`,
      `L2TP server ${x.l2tp ? (x.ipsec ? "on with IPsec" : "on") : "off"}`,
    )],
    ["sstp", wrap(`/interface sstp-server server set enabled=${yn(x.sstp)} default-profile=hotspotpro-vpn`, `SSTP server ${x.sstp ? "on" : "off"}`)],
    ["ovpn", wrap(
      `:do { /interface ovpn-server server set enabled=${yn(x.ovpn)} default-profile=hotspotpro-vpn } on-error={ /interface ovpn-server server set [find] disabled=${yn(!x.ovpn)} default-profile=hotspotpro-vpn }`,
      `OpenVPN server ${x.ovpn ? "on" : "off"}`,
    )],
  ];
  const lines = all.filter(([key]) => key === null || changed(key as "pptp" | "l2tp" | "sstp" | "ovpn")).map(([, line]) => line);
  return lines;
}
