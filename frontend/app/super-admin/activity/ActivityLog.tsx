"use client";

// Everything done on the platform in one list, split by who did it: businesses, agents, the super admin, others.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";

import { ListBar } from "../ListBar";
import { Badge, Card, Loading, Table, Td, api, downloadPdf, quietButton, useApi, when } from "../ui";

export type Group = "business" | "agent" | "super" | "other";
export type Entry = { id: string; at: string; group: Group; type: string; text: string; who: string; tenantId: string | null; business: string | null; ip: string | null };
type Page = { entries: Entry[]; total: number; counts: Record<Group | "all", number>; businesses: { id: string; name: string }[] };

const GROUP: Record<Group, { label: string; one: string; tone: "blue" | "amber" | "green" | "grey" }> = {
  business: { label: "Businesses", one: "Business", tone: "blue" },
  agent: { label: "Agents", one: "Agent", tone: "amber" },
  super: { label: "Super admin", one: "Super admin", tone: "green" },
  other: { label: "Customers and system", one: "System", tone: "grey" },
};
const PILLS = ["all", "business", "agent", "super", "other"] as const;
const STEP = 100;
const MOST = 5000;

export const GroupBadge = ({ group }: { group: Group }) => <Badge tone={GROUP[group].tone}>{GROUP[group].one}</Badge>;
const area = (type: string) => { const t = type.replace(/-/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

export function ActivityLog({ from, to, label, clients }: { from: number; to: number | null; label: string; /** Only businesses installers built. */ clients?: boolean }) {
  const [group, setGroup] = useState<Group | "all">("all");
  const [tenant, setTenant] = useState("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(STEP);
  const [problem, setProblem] = useState("");
  // Search a moment after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const url = (n: number) => {
    const p = new URLSearchParams({ view: "all", limit: String(n), from: String(from) });
    if (to !== null) p.set("to", String(to));
    if (group !== "all") p.set("group", group);
    if (tenant) p.set("tenant", tenant);
    if (clients) p.set("clients", "1");
    if (q) p.set("q", q);
    return `/api/super/activity?${p}`;
  };
  const { data, error } = useApi<Page>(url(limit));
  if (!data) return <Loading error={error} />;

  async function download() {
    setProblem("");
    try {
      const all = await api<Page>(url(MOST));
      const rows = all.entries.map((e) => [when(e.at), GROUP[e.group].one, e.who, e.business ?? "", area(e.type), e.text]);
      downloadPdf(`Activity, ${group === "all" ? "everyone" : GROUP[group].label}, ${label}`, [["When", "Group", "Who", "Business", "Type", "What happened"], ...rows], "activity");
    } catch (e) {
      setProblem((e as Error).message);
    }
  }

  return (
    <div data-testid="super-activity-log">
      <ListBar
        query={typed}
        onQuery={setTyped}
        placeholder="Search what happened, a person or a business"
        pills={PILLS.map((id) => ({ id, label: id === "all" ? "Everyone" : GROUP[id].label, count: data.counts[id] }))}
        value={group}
        onPick={(id) => { setGroup(id); setLimit(STEP); }}
        testId="activity-group"
      >
        <select value={tenant} onChange={(e) => { setTenant(e.target.value); setLimit(STEP); }} aria-label="Business" className="h-10 max-w-[220px] rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink">
          <option value="">{clients ? "All client businesses" : "All businesses"}</option>
          {[...data.businesses].sort((a, b) => a.name.localeCompare(b.name)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <button type="button" onClick={() => void download()} disabled={!data.total} className={`${quietButton} inline-flex items-center gap-2`}><Download size={16} /> PDF</button>
      </ListBar>
      {problem && <p className="mb-3 text-sm text-red-600">{problem}</p>}
      <Card>
        <Table head={["When", "Who", "Business", "What happened", "Type", "From"]} empty={data.entries.length ? undefined : "Nothing in this period."}>
          {data.entries.map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap">{when(e.at)}</Td>
              <Td><span className="flex flex-wrap items-center gap-2">{e.who !== GROUP[e.group].one && <span className="font-semibold text-ink">{e.who}</span>}<GroupBadge group={e.group} /></span></Td>
              <Td>{e.tenantId && e.business ? <Link href={`/super-admin/businesses/${e.tenantId}`} className="font-semibold text-ink hover:underline">{e.business}</Link> : "—"}</Td>
              <Td className="min-w-[240px]">{e.text}</Td>
              <Td className="whitespace-nowrap">{area(e.type)}</Td>
              <Td className="font-mono text-xs">{e.ip ?? "—"}</Td>
            </tr>
          ))}
        </Table>
        {data.total > data.entries.length && (
          <div className="flex flex-wrap items-center justify-center gap-3 p-4 text-sm text-muted">
            Showing {data.entries.length.toLocaleString()} of {data.total.toLocaleString()}
            {limit < MOST && <button type="button" onClick={() => setLimit((n) => Math.min(MOST, n + STEP))} className={quietButton}>Show more</button>}
          </div>
        )}
      </Card>
    </div>
  );
}
