"use client";

// Every router in every business, in one place: live status (from check-ins), the ones whose setup was never
// finished, the ones unused for 30 days, the business and site each belongs to, and what has happened on it
// lately, and the access points, links and switches heard on it, with its map. Read-only; open a business to act.

import { Fragment, Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bell, ChevronDown, ChevronRight } from "lucide-react";

import { ListBar } from "../ListBar";
import { AlertSettings } from "./AlertSettings";
import { OneRouter } from "./OneRouter";
import { Badge, Card, Loading, Table, Td, ago, inputClass, quietButton, useApi, PageInfo } from "../ui";

type Live = "online" | "offline" | "disabled";
type Group = "active" | "pending" | "archived";
type PlatformRouter = {
  tenantId: string;
  business: string;
  owner: { name: string; email: string } | null;
  site: string;
  name: string;
  ip: string;
  vendor: string;
  model: string;
  live: Live;
  group: Group;
  provisioningStatus: string;
  loginMode: string;
  clients: number;
  cpu: number;
  memory: number;
  lastCheckInAt: string | null;
  lastUsedAt: string | null;
  provisionedAt: string | null;
  lastError: string | null;
  activity: Array<{ at: string; text: string }>;
};
type Setup = {
  tenantId: string;
  business: string;
  owner: { name: string; email: string } | null;
  token: string;
  vendor: string;
  name: string;
  stage: "details" | "command";
  site: string;
  startedAtMs: number;
  updatedAtMs: number;
};

/** What is heard on a router: devices on, off, and cut off behind one that is off. */
type Heard = { tenantId: string; ip: string; on: number; off: { name: string; port: string }[]; cut: number; people: number };

type Show = "all" | "online" | "offline" | "device" | "disabled" | "unfinished" | "archived";
const SHOWS: [Show, string][] = [
  ["all", "All routers"], ["online", "Online"], ["offline", "Offline"], ["device", "A device is off"], ["disabled", "Disabled"], ["unfinished", "Unfinished"], ["archived", "Not used for a month"],
];
const shows = (r: PlatformRouter, show: Show, heard?: Heard) =>
  show === "all" || (show === "device" ? !!heard?.off.length : (show === "unfinished" ? r.group === "pending" : show === "archived" ? r.group === "archived" : r.live === show));
const LIVE_BADGE: Record<Live, { tone: "green" | "red" | "grey"; label: string }> = {
  online: { tone: "green", label: "Online" },
  offline: { tone: "red", label: "Offline" },
  disabled: { tone: "grey", label: "Disabled" },
};

function PlatformRouters({ first }: { first: Show }) {
  const { data, error } = useApi<{ routers: PlatformRouter[]; setups: Setup[] }>("/api/super/routers", 10000);
  const [show, setShow] = useState<Show>(first);
  const [alerts, setAlerts] = useState(false);
  const net = useApi<{ routers: Heard[] }>("/api/super/network");
  const [business, setBusiness] = useState("all");
  const [site, setSite] = useState("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const routers = useMemo(() => data?.routers ?? [], [data]);
  const setups = useMemo(() => data?.setups ?? [], [data]);
  const businesses = useMemo(
    () => [...new Map([...routers, ...setups].map((r) => [r.tenantId, r.business])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    [routers, setups],
  );
  const sites = useMemo(
    () => [...new Set([...routers, ...setups].filter((r) => business === "all" || r.tenantId === business).map((r) => r.site).filter(Boolean))].sort(),
    [routers, setups, business],
  );

  const heard = new Map((net.data?.routers ?? []).map((h) => [`${h.tenantId}|${h.ip}`, h]));
  const heardOn = (r: PlatformRouter) => heard.get(`${r.tenantId}|${r.ip}`);
  const matches = (text: string) => !query.trim() || text.toLowerCase().includes(query.trim().toLowerCase());
  const rows = routers.filter(
    (r) =>
      shows(r, show, heardOn(r)) &&
      (business === "all" || r.tenantId === business) &&
      (site === "all" || r.site === site) &&
      matches(`${r.name} ${r.ip} ${r.business} ${r.site} ${r.owner?.name ?? ""} ${r.owner?.email ?? ""} ${r.model} ${heardOn(r)?.off.map((o) => o.name).join(" ") ?? ""}`),
  ).sort((a, b) => (heardOn(b)?.off.length ?? 0) - (heardOn(a)?.off.length ?? 0));
  const sum = (f: (h: Heard) => number) => rows.reduce((n, r) => { const h = heardOn(r); return h ? n + f(h) : n; }, 0);
  const setupRows = setups.filter(
    (s) =>
      (show === "unfinished" || show === "all") &&
      (business === "all" || s.tenantId === business) &&
      (site === "all" || s.site === site) &&
      matches(`${s.name} ${s.vendor} ${s.business} ${s.site} ${s.owner?.name ?? ""} ${s.owner?.email ?? ""}`),
  );

  if (!data) return <Loading error={error} />;

  return (
    <>
      <PageInfo>Every router in every business, updated every 10 seconds, with the access points, links and switches heard on it. The ones with a device off come first. Click one for its details and what happened on it lately; See map shows its devices and who is on each. Unfinished routers were started but never connected: a good reason to call the owner.</PageInfo>

      <ListBar
        query={query} onQuery={setQuery} placeholder="Search router, IP, device, business, owner or site" testId="routers" value={show} onPick={setShow}
        pills={SHOWS.map(([id, label]) => ({ id, label, count: routers.filter((r) => shows(r, id, heardOn(r))).length + (id === "all" || id === "unfinished" ? setups.length : 0) })).filter((p) => p.id !== "disabled" || p.count > 0 || show === "disabled")}
      >
        <select value={business} onChange={(e) => { setBusiness(e.target.value); setSite("all"); }} className={`${inputClass} w-auto! max-w-60`} aria-label="Business">
          <option value="all">All businesses</option>
          {businesses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        {business !== "all" && sites.length > 1 && (
          <select value={site} onChange={(e) => setSite(e.target.value)} className={`${inputClass} w-auto! max-w-48`} aria-label="Site">
            <option value="all">All sites</option>
            {sites.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        )}
        <button type="button" aria-expanded={alerts} onClick={() => setAlerts((v) => !v)} className={`inline-flex items-center gap-2 ${quietButton}`} data-testid="alerts-button"><Bell size={15} /> Alerts</button>
      </ListBar>
      {alerts && <AlertSettings />}

      <Card
        flush title={`${rows.length + setupRows.length} router${rows.length + setupRows.length === 1 ? "" : "s"}`}
        action={(
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" data-testid="network-summary">
            <span><b className="text-ink">{rows.filter((r) => r.live === "online").length}</b> online</span>
            <span><b className="text-ink">{sum((h) => h.on)}</b> devices on</span>
            <span><b className="text-ink">{sum((h) => h.off.length + h.cut)}</b> devices off</span>
            <span><b className="text-ink">{rows.reduce((n, r) => n + (r.live === "online" ? r.clients : 0), 0)}</b> users online</span>
          </p>
        )}
      >
        <Table
          head={["Router", "Status", "Business", "Site", "Users", "Devices", "Last seen", ""]}
          empty={rows.length || setupRows.length ? undefined : query || business !== "all" ? "No routers match." : show === "unfinished" ? "No unfinished routers. Every router that was started has connected." : "No routers here."}
        >
          {rows.map((r) => {
            const key = `${r.tenantId}-${r.ip}`;
            const expanded = open === key;
            return (
              <Fragment key={key}>
                <tr data-testid="platform-router-row" className="cursor-pointer hover:bg-soft-2" onClick={() => setOpen(expanded ? null : key)}>
                  <Td className="font-semibold text-ink">
                    <span className="flex items-center gap-1.5">
                      {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {r.name}
                    </span>
                    <span className="block pl-5 font-mono text-xs font-normal text-muted">
                      {r.ip.startsWith("pending-") ? "" : `${r.ip} · `}{r.vendor}{r.model ? ` ${r.model}` : ""}
                    </span>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={LIVE_BADGE[r.live].tone}>{LIVE_BADGE[r.live].label}</Badge>
                      {r.group === "pending" && <Badge tone="amber">Setup not finished</Badge>}
                      {r.group === "archived" && <Badge tone="grey">Not used</Badge>}
                      {r.lastError && <Badge tone="red">Error</Badge>}
                    </div>
                  </Td>
                  <Td>
                    <Link href={`/super-admin/businesses/${r.tenantId}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:underline">
                      {r.business}
                    </Link>
                    {r.owner && <span className="block text-xs text-muted">{r.owner.name || r.owner.email}</span>}
                  </Td>
                  <Td>{r.site || <span className="text-faint">—</span>}</Td>
                  <Td className="tabular-nums">{r.live === "online" ? r.clients : <span className="text-faint">—</span>}</Td>
                  <Td>
                    {(() => {
                      const h = heardOn(r);
                      if (!h || !(h.on + h.off.length + h.cut)) return <span className="text-faint">—</span>;
                      return <>{h.on > 0 && <span className="block">{h.on} on</span>}{h.off.length > 0 && <span className="block text-xs font-semibold text-[#dc2626]">Off: {h.off.map((o) => `${o.name}${o.port ? ` (${o.port})` : ""}`).join(", ")}{h.cut ? ` + ${h.cut} cut off` : ""}</span>}</>;
                    })()}
                  </Td>
                  <Td className="text-xs">{r.lastCheckInAt ? ago(r.lastCheckInAt) : <span className="text-faint">Never</span>}</Td>
                  <Td>{heardOn(r) && <Link href={`/super-admin/routers?tenant=${encodeURIComponent(r.tenantId)}&ip=${encodeURIComponent(r.ip)}`} onClick={(e) => e.stopPropagation()} data-testid="see-map" className="whitespace-nowrap font-semibold text-ink underline">See map</Link>}</Td>
                </tr>
                {expanded && (
                  <tr data-testid="platform-router-detail">
                    <td colSpan={8} className="bg-soft-2 px-5 py-3">
                      <div className="grid gap-4 text-xs sm:grid-cols-3">
                        <div className="space-y-1">
                          <p><span className="text-muted">Setup:</span> {r.provisioningStatus || "—"}{r.provisionedAt ? ` · ${ago(r.provisionedAt)}` : ""}</p>
                          {r.live === "online" && <p><span className="text-muted">Load:</span> CPU {r.cpu}% · Memory {r.memory}%</p>}
                          <p><span className="text-muted">Logins:</span> {r.loginMode === "cloud" ? "Cloud RADIUS" : r.loginMode === "local" ? "Local" : "—"}</p>
                          <p><span className="text-muted">Last in use:</span> {r.lastUsedAt ? ago(r.lastUsedAt) : "—"}</p>
                          {r.owner?.email && <p><span className="text-muted">Owner:</span> {r.owner.email}</p>}
                          {r.lastError && <p className="text-[#dc2626]">{r.lastError}</p>}
                        </div>
                        <div className="sm:col-span-2">
                          <p className="mb-1 font-bold text-ink">Recent activity</p>
                          {r.activity.length ? (
                            <ul className="space-y-0.5">
                              {r.activity.map((a, i) => (
                                <li key={i} className="flex gap-2">
                                  <span className="w-20 shrink-0 text-muted">{a.at ? ago(a.at) : ""}</span>
                                  <span className="text-ink-2">{a.text}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-faint">Nothing recorded yet.</p>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {setupRows.map((s) => (
            <tr key={`setup-${s.tenantId}-${s.token}`} data-testid="platform-setup-row">
              <Td className="font-semibold text-ink">
                {s.name || <span className="text-faint">No name yet</span>}
                <span className="block text-xs font-normal text-muted">{s.vendor}</span>
              </Td>
              <Td>
                <Badge tone="amber">{s.stage === "command" ? "Waiting for the router" : "Stopped at the details"}</Badge>
              </Td>
              <Td>
                <Link href={`/super-admin/businesses/${s.tenantId}`} className="font-semibold text-ink hover:underline">{s.business}</Link>
                {s.owner && <span className="block text-xs text-muted">{[s.owner.name, s.owner.email].filter(Boolean).join(" · ")}</span>}
              </Td>
              <Td>{s.site || <span className="text-faint">—</span>}</Td>
              <Td className="text-faint">—</Td>
              <Td className="text-faint">—</Td>
              <Td className="text-xs">{s.updatedAtMs ? `Changed ${ago(new Date(s.updatedAtMs).toISOString())}` : "—"}{s.startedAtMs ? <span className="block text-muted">Started {ago(new Date(s.startedAtMs).toISOString())}</span> : null}</Td>
              <Td>{null}</Td>
            </tr>
          ))}
        </Table>
      </Card>

    </>
  );
}

/** Starts afresh when the address asks for another list (a menu search result opened from this same page). */
function RoutersByAddress() {
  const params = useSearchParams();
  const asked = params.get("show"), tenant = params.get("tenant"), ip = params.get("ip");
  const first = SHOWS.find(([id]) => id === asked)?.[0] ?? "all";
  if (tenant && ip) return <OneRouter key={`${tenant}|${ip}`} tenant={tenant} ip={ip} />;
  return <PlatformRouters key={first} first={first} />;
}

export default function PlatformRoutersPage() {
  return <Suspense fallback={<Loading error={null} />}><RoutersByAddress /></Suspense>;
}
