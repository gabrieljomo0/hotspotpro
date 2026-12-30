"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

import { Badge, Card, Loading, Table, Td, ago, quietButton, useApi, PageInfo } from "../ui";
import { ListBar } from "../ListBar";
import { openDashboard } from "../openDashboard";

type Person = { tenantId: string; business: string; kind: "owner" | "super admin" | "staff" | "agent" | "installer"; name: string; email: string; status: string; lastLoginAt?: string | null; agentId?: string; phone?: string; routers?: string[] };

const KINDS: [Person["kind"] | "all", string][] = [["all", "Everyone"], ["owner", "Owners"], ["staff", "Staff"], ["agent", "Agents"], ["installer", "Installers"], ["super admin", "Super admin"]];

export default function PeoplePage() {
  const { data, error } = useApi<{ people: Person[] }>("/api/super/people");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Person["kind"] | "all">("all");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.people ?? []).filter((p) => (kind === "all" || p.kind === kind) && (!q || `${p.name} ${p.email} ${p.phone ?? ""} ${p.business} ${p.routers?.join(" ") ?? ""}`.toLowerCase().includes(q)));
  }, [data, query, kind]);
  const [problem, setProblem] = useState("");
  /** An agent's own portal, anybody else's business. */
  const open = (p: Person) => {
    setProblem("");
    void openDashboard(p.tenantId, p.agentId ? `/agent-portal/${encodeURIComponent(p.agentId)}` : "/dashboards").catch((e: Error) => setProblem(e.message));
  };
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageInfo>Everyone with a login on the platform: business owners, their staff, their agents and their installers. Open takes you into the portal of an agent, or the business of anybody else, with full access.</PageInfo>
      {problem && <p role="alert" className="mb-3 text-sm font-semibold text-red-600">{problem}</p>}
      <ListBar
        query={query} onQuery={setQuery} placeholder="Search by name, email, phone, business or router" testId="role" value={kind} onPick={setKind}
        pills={KINDS.map(([id, label]) => ({ id, label, count: id === "all" ? data.people.length : data.people.filter((p) => p.kind === id).length }))}
      />
      <Card flush>
        <Table head={["Person", "Role", "Business", "Status", "Last signed in", ""]} empty={rows.length ? undefined : "No one matches."}>
          {rows.map((p, i) => (
            <tr key={`${p.email}-${p.kind}-${i}`}>
              <Td>
                <span className="block font-semibold text-ink">{p.name || "—"}</span>
                {p.email && <span className="block text-xs text-muted [overflow-wrap:anywhere]">{p.email}</span>}
              </Td>
              <Td><Badge tone={p.kind === "super admin" ? "blue" : p.kind === "owner" ? "green" : "grey"}>{p.kind}</Badge></Td>
              <Td><Link href={`/super-admin/businesses/${p.tenantId}`} className="hover:text-ink">{p.business}</Link>{!!p.routers?.length && <span className="block text-xs text-muted">Router: {p.routers.join(", ")}</span>}</Td>
              <Td><Badge tone={/^active$/i.test(p.status) ? "green" : /suspend/i.test(p.status) ? "red" : "amber"}>{p.status || "—"}</Badge></Td>
              <Td>{p.lastLoginAt !== undefined ? ago(p.lastLoginAt) : "—"}</Td>
              <Td>{p.business !== "—" && <button type="button" className={`${quietButton} py-1.5!`} onClick={() => open(p)} data-testid="person-open">Open</button>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
