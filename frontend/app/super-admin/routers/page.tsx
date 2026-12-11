"use client";

// Every router in every business, in one place: live status (from check-ins), which group it is in
// (Active = setup finished, Pending = not finished, Archived = finished but unused for 30 days), the
// business and site it belongs to, and what has happened on it lately. Read-only; open a business to act.

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Search } from "lucide-react";

import { Badge, Card, Loading, Table, Td, ago, inputClass, useApi } from "../ui";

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

const TABS: Array<[Group | "all", string]> = [
  ["active", "Active"],
  ["pending", "Pending"],
  ["archived", "Archived"],
  ["all", "All routers"],
];
const LIVE_BADGE: Record<Live, { tone: "green" | "red" | "grey"; label: string }> = {
  online: { tone: "green", label: "Online" },
  offline: { tone: "red", label: "Offline" },
  disabled: { tone: "grey", label: "Disabled" },
};

export default function PlatformRoutersPage() {
  const { data, error } = useApi<{ routers: PlatformRouter[]; setups: Setup[] }>("/api/super/routers", 10000);
  const [tab, setTab] = useState<Group | "all">("active");
  const [live, setLive] = useState<"any" | Live>("any");
  const [business, setBusiness] = useState("all");
  const [site, setSite] = useState("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const routers = useMemo(() => data?.routers ?? [], [data]);
  const setups = useMemo(() => data?.setups ?? [], [data]);
  const businesses = useMemo(
    () => [...new Map(routers.map((r) => [r.tenantId, r.business])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    [routers],
  );
  const sites = useMemo(
    () => [...new Set(routers.filter((r) => business === "all" || r.tenantId === business).map((r) => r.site).filter(Boolean))].sort(),
    [routers, business],
  );

  const matches = (text: string) => !query.trim() || text.toLowerCase().includes(query.trim().toLowerCase());
  const rows = routers.filter(
    (r) =>
      (tab === "all" || r.group === tab) &&
      (live === "any" || r.live === live) &&
      (business === "all" || r.tenantId === business) &&
      (site === "all" || r.site === site) &&
      matches(`${r.name} ${r.ip} ${r.business} ${r.site} ${r.owner?.name ?? ""} ${r.owner?.email ?? ""} ${r.model}`),
  );
  const setupRows = setups.filter(
    (s) =>
      (tab === "pending" || tab === "all") &&
      live === "any" &&
      (business === "all" || s.tenantId === business) &&
      (site === "all" || s.site === site) &&
      matches(`${s.name} ${s.business} ${s.site} ${s.owner?.name ?? ""} ${s.owner?.email ?? ""}`),
  );

  const feed = useMemo(
    () =>
      rows
        .flatMap((r) => r.activity.map((a) => ({ ...a, router: r.name, business: r.business, tenantId: r.tenantId })))
        .filter((a) => a.at)
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, 40),
    [rows],
  );

  if (!data) return <Loading error={error} />;

  const count = (g: Group) => routers.filter((r) => r.group === g).length;
  const online = routers.filter((r) => r.live === "online").length;
  const offline = routers.filter((r) => r.live === "offline").length;
  const pendingTotal = count("pending") + setups.length;

  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Routers</h1>
      <p className="mb-6 text-sm text-muted">Every router in every business, updated every 10 seconds.</p>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="platform-router-stats">
        <Tile label="All routers" value={routers.length} onClick={() => { setTab("all"); setLive("any"); }} />
        <Tile label="Online" value={online} dot="#16a34a" onClick={() => { setTab("all"); setLive("online"); }} />
        <Tile label="Offline" value={offline} dot="#dc2626" onClick={() => { setTab("all"); setLive("offline"); }} />
        <Tile label="Active" value={count("active")} onClick={() => { setTab("active"); setLive("any"); }} />
        <Tile label="Pending" value={pendingTotal} dot="#f59e0b" onClick={() => { setTab("pending"); setLive("any"); }} />
        <Tile label="Archived" value={count("archived")} onClick={() => { setTab("archived"); setLive("any"); }} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist" data-testid="platform-router-tabs">
        {TABS.map(([id, label]) => {
          const n = id === "all" ? routers.length + setups.length : id === "pending" ? pendingTotal : count(id);
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === id ? "bg-ink text-surface" : "text-ink-2 hover:bg-soft"}`}
            >
              {label} <span className="ml-1 tabular-nums opacity-70">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search router, IP, business, owner or site" className={`${inputClass} pl-9`} />
        </div>
        <select value={live} onChange={(e) => setLive(e.target.value as "any" | Live)} className={`${inputClass} w-auto`} aria-label="Status">
          <option value="any">Any status</option>
          <option value="online">Online</option>
          <option value="offline">Offline</option>
          <option value="disabled">Disabled</option>
        </select>
        <select value={business} onChange={(e) => { setBusiness(e.target.value); setSite("all"); }} className={`${inputClass} w-auto`} aria-label="Business">
          <option value="all">All businesses</option>
          {businesses.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select value={site} onChange={(e) => setSite(e.target.value)} className={`${inputClass} w-auto`} aria-label="Site">
          <option value="all">All sites</option>
          {sites.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <Card flush>
        <Table
          head={["Router", "Status", "Business", "Site", "Users", "Load", "Last check-in"]}
          empty={rows.length || setupRows.length ? undefined : "No routers match."}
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
                      {r.ip} · {r.vendor}{r.model ? ` ${r.model}` : ""}
                    </span>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={LIVE_BADGE[r.live].tone}>{LIVE_BADGE[r.live].label}</Badge>
                      {r.group === "pending" && <Badge tone="amber">Pending</Badge>}
                      {r.group === "archived" && <Badge tone="grey">Archived</Badge>}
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
                  <Td className="text-xs tabular-nums text-muted">{r.live === "online" ? `CPU ${r.cpu}% · Mem ${r.memory}%` : "—"}</Td>
                  <Td className="text-xs">{r.lastCheckInAt ? ago(r.lastCheckInAt) : <span className="text-faint">Never</span>}</Td>
                </tr>
                {expanded && (
                  <tr data-testid="platform-router-detail">
                    <td colSpan={7} className="bg-soft-2 px-5 py-3">
                      <div className="grid gap-4 text-xs sm:grid-cols-3">
                        <div className="space-y-1">
                          <p><span className="text-muted">Setup:</span> {r.provisioningStatus || "—"}{r.provisionedAt ? ` · ${ago(r.provisionedAt)}` : ""}</p>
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
                <span className="block text-xs font-normal text-muted">{s.vendor} · add not finished</span>
              </Td>
              <Td>
                <Badge tone="amber">{s.stage === "command" ? "Waiting for router" : "Filling in details"}</Badge>
              </Td>
              <Td>
                <Link href={`/super-admin/businesses/${s.tenantId}`} className="font-semibold text-ink hover:underline">{s.business}</Link>
                {s.owner && <span className="block text-xs text-muted">{s.owner.name || s.owner.email}</span>}
              </Td>
              <Td>{s.site || <span className="text-faint">—</span>}</Td>
              <Td className="text-faint">—</Td>
              <Td className="text-faint">—</Td>
              <Td className="text-xs">{s.updatedAtMs ? `Changed ${ago(new Date(s.updatedAtMs).toISOString())}` : "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>

      <div className="mt-6">
        <Card title="Router activity" subtitle="Latest events on the routers listed above, newest first.">
          {feed.length ? (
            <ul className="divide-y divide-line-soft text-sm" data-testid="platform-router-feed">
              {feed.map((a, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                  <span className="w-24 shrink-0 text-xs text-muted">{ago(a.at)}</span>
                  <span className="font-semibold text-ink">{a.router}</span>
                  <Link href={`/super-admin/businesses/${a.tenantId}`} className="text-xs text-muted hover:underline">{a.business}</Link>
                  <span className="basis-full pl-[6.75rem] text-ink-2 sm:basis-auto sm:pl-0">{a.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-faint">No router activity recorded yet.</p>
          )}
        </Card>
      </div>
    </>
  );
}

function Tile({ label, value, dot, onClick }: { label: string; value: number; dot?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl border border-line bg-surface px-4 py-3 text-left hover:bg-soft-2">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}
        {label}
      </p>
      <p className="text-2xl font-black tabular-nums text-ink">{value}</p>
    </button>
  );
}
