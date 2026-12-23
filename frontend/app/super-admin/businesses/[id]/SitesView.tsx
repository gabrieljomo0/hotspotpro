"use client";

// Super admin: the business site by site. For each site: what may need a hand, its routers (live state,
// recent router log and activity), the agents selling there (stock, sales, what they did lately) and the
// team members who can work there.
import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, LifeBuoy } from "lucide-react";

import { Badge, Card, Table, Td, ago, money, when } from "../../ui";

export type SiteView = {
  id: string;
  name: string;
  help: string[];
  routers: {
    ip: string; name: string; live: "online" | "offline" | "disabled"; group: string; clients: number; lastCheckInAt: string | null; lastError: string | null;
    activity: { at: string; text: string }[];
    logs: { at: string; topics: string; message: string }[];
  }[];
  agents: {
    id: string; name: string; phone: string; role: string; status: string; isDefault: boolean; lastLogin: string;
    stockLeft: number; sold7d: number; sales7d: number; soldTotal: number; lastSaleAt: string | null;
    activity: { at: string; text: string }[];
  }[];
  people: { name: string; email: string; phone: string; role: string; isOwner: boolean; allSites: boolean }[];
};

function Expand({ open }: { open: boolean }) {
  return open ? <ChevronDown size={14} className="text-muted" /> : <ChevronRight size={14} className="text-muted" />;
}

function Lines({ rows, empty }: { rows: { at: string; text: string; tag?: string }[]; empty: string }) {
  if (!rows.length) return <p className="text-xs text-faint">{empty}</p>;
  return (
    <ul className="max-h-72 space-y-1 overflow-auto">
      {rows.map((r, i) => (
        <li key={i} className="flex gap-3 text-xs">
          <span className="w-36 shrink-0 text-muted">{when(r.at)}</span>
          {r.tag && <span className="w-28 shrink-0 truncate text-faint">{r.tag}</span>}
          <span className="text-ink">{r.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function SitesView({ sites, currency }: { sites: SiteView[]; currency: string }) {
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [open, setOpen] = useState<string | null>(null);
  const site = sites.find((s) => s.id === siteId) ?? sites[0];
  if (!site) return <Card title="Sites"><p className="p-5 text-sm text-muted">This business has no sites or routers yet.</p></Card>;
  const toggle = (key: string) => setOpen((o) => (o === key ? null : key));

  return (
    <div className="space-y-5" data-testid="business-sites">
      {/* site picker */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {sites.map((s) => {
          const online = s.routers.filter((r) => r.live === "online").length;
          return (
            <button
              key={s.id || "none"}
              type="button"
              onClick={() => { setSiteId(s.id); setOpen(null); }}
              className={`rounded-xl border p-4 text-left ${s.id === site.id ? "border-primary bg-soft" : "border-line bg-surface hover:bg-soft"}`}
              data-testid="site-pick"
            >
              <p className="font-bold text-ink">{s.name}</p>
              <p className="mt-1 text-xs text-muted">{online}/{s.routers.length} routers online · {((n) => `${n} agent${n === 1 ? "" : "s"}`)(s.agents.filter((a) => !a.isDefault).length)} · {s.people.length} team</p>
              {s.help.length > 0 && <p className="mt-1 text-xs font-semibold" style={{ color: "#b45309" }}>{s.help.length} thing{s.help.length === 1 ? "" : "s"} may need help</p>}
            </button>
          );
        })}
      </div>

      {/* may need help */}
      <Card title={`${site.name}: may need help`}>
        {site.help.length === 0 ? (
          <p className="p-5 text-sm text-muted">Nothing stands out at this site.</p>
        ) : (
          <ul className="space-y-1.5 p-5" data-testid="site-help">
            {site.help.map((h, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-ink"><LifeBuoy size={14} className="mt-0.5 shrink-0" style={{ color: "#b45309" }} />{h}</li>
            ))}
          </ul>
        )}
      </Card>

      {/* routers */}
      <Card title="Routers" subtitle="Click a router for its recent log and activity." flush>
        <Table head={["Router", "Status", "Users", "Last check-in", "Problem"]} empty={site.routers.length ? undefined : "No routers at this site."}>
          {site.routers.map((r) => {
            const key = `r-${r.ip}`;
            const isOpen = open === key;
            return (
              <Fragment key={key}>
                <tr className="cursor-pointer border-t border-line-soft hover:bg-soft-2" onClick={() => toggle(key)} data-testid="site-router-row">
                  <Td><span className="flex items-center gap-2"><Expand open={isOpen} /><span><span className="block font-semibold text-ink">{r.name}</span><span className="block text-xs text-muted">{r.ip}</span></span></span></Td>
                  <Td>{r.group === "pending" ? <Badge tone="amber">Setup not finished</Badge> : r.live === "online" ? <Badge tone="green">Online</Badge> : r.live === "disabled" ? <Badge tone="grey">Disabled</Badge> : <Badge tone="red">Offline</Badge>}</Td>
                  <Td>{r.clients}</Td>
                  <Td>{r.lastCheckInAt ? ago(r.lastCheckInAt) : "never"}</Td>
                  <Td><span className="text-xs text-muted">{r.lastError || "—"}</span></Td>
                </tr>
                {isOpen && (
                  <tr className="bg-soft-2">
                    <td colSpan={5} className="px-8 py-4">
                      <div className="grid gap-5 lg:grid-cols-2">
                        <div>
                          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Activity</p>
                          <Lines rows={r.activity} empty="No activity recorded." />
                        </div>
                        <div>
                          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Router log (newest first)</p>
                          <Lines rows={r.logs.map((l) => ({ at: l.at, tag: l.topics, text: l.message }))} empty="The router has not sent any log lines." />
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </Table>
      </Card>

      {/* agents */}
      <Card title="Agents" subtitle="Agents assigned to this site's routers. Click an agent to see what they did lately." flush>
        <Table head={["Agent", "Status", "Last sign-in", "Stock left", "Sold (7 days)", "Sold (all)", "Last sale"]} empty={site.agents.length ? undefined : "No agents on this site's routers."}>
          {site.agents.map((a) => {
            const key = `a-${a.id}`;
            const isOpen = open === key;
            return (
              <Fragment key={key}>
                <tr className="cursor-pointer border-t border-line-soft hover:bg-soft-2" onClick={() => toggle(key)} data-testid="site-agent-row">
                  <Td><span className="flex items-center gap-2"><Expand open={isOpen} /><span><span className="block font-semibold text-ink">{a.name}</span><span className="block text-xs text-muted">{a.isDefault ? "Office / owner" : a.role}{a.phone ? ` · ${a.phone}` : ""}</span></span></span></Td>
                  <Td><Badge tone={a.status === "Active" ? "green" : a.status === "Suspended" ? "red" : "amber"}>{a.status || "—"}</Badge></Td>
                  <Td>{a.lastLogin || "—"}</Td>
                  <Td>{a.stockLeft}</Td>
                  <Td>{a.sold7d} · {money({ [currency]: a.sales7d })}</Td>
                  <Td>{a.soldTotal}</Td>
                  <Td>{a.lastSaleAt ? ago(a.lastSaleAt) : "never"}</Td>
                </tr>
                {isOpen && (
                  <tr className="bg-soft-2">
                    <td colSpan={7} className="px-8 py-4">
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">What {a.name} did lately</p>
                      <Lines rows={a.activity} empty="No vouchers received or sold yet." />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </Table>
      </Card>

      {/* team */}
      <Card title="Team members who can work here" flush>
        <Table head={["Name", "Contact", "Role", "Access"]} empty={site.people.length ? undefined : "No team members have access to this site."}>
          {site.people.map((p, i) => (
            <tr key={i} className="border-t border-line-soft">
              <Td><span className="font-semibold text-ink">{p.name || "—"}</span></Td>
              <Td><span className="text-xs">{[p.email, p.phone].filter(Boolean).join(" · ") || "—"}</span></Td>
              <Td>{p.isOwner ? "Owner" : p.role || "—"}</Td>
              <Td>{p.isOwner || p.allSites ? "All sites" : "This site"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
