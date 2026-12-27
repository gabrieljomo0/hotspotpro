"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

import { Badge, Card, Loading, Table, Td, ago, useApi, PageInfo } from "../ui";
import { ListBar } from "../ListBar";

type Person = { tenantId: string; business: string; kind: "owner" | "super admin" | "staff" | "agent" | "installer"; name: string; email: string; status: string; lastLoginAt?: string | null };

const KINDS: [Person["kind"] | "all", string][] = [["all", "Everyone"], ["owner", "Owners"], ["staff", "Staff"], ["agent", "Agents"], ["installer", "Installers"], ["super admin", "Super admin"]];

export default function PeoplePage() {
  const { data, error } = useApi<{ people: Person[] }>("/api/super/people");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Person["kind"] | "all">("all");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.people ?? []).filter((p) => (kind === "all" || p.kind === kind) && (!q || `${p.name} ${p.email} ${p.business}`.toLowerCase().includes(q)));
  }, [data, query, kind]);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageInfo>Everyone with a login on the platform: business owners, their staff, their agents and their installers.</PageInfo>
      <ListBar
        query={query} onQuery={setQuery} placeholder="Search by name, email or business" testId="role" value={kind} onPick={setKind}
        pills={KINDS.map(([id, label]) => ({ id, label, count: id === "all" ? data.people.length : data.people.filter((p) => p.kind === id).length }))}
      />
      <Card flush>
        <Table head={["Person", "Role", "Business", "Status", "Last signed in"]} empty={rows.length ? undefined : "No one matches."}>
          {rows.map((p, i) => (
            <tr key={`${p.email}-${p.kind}-${i}`}>
              <Td>
                <span className="block font-semibold text-ink">{p.name || "—"}</span>
                {p.email && <span className="block text-xs text-muted [overflow-wrap:anywhere]">{p.email}</span>}
              </Td>
              <Td><Badge tone={p.kind === "super admin" ? "blue" : p.kind === "owner" ? "green" : "grey"}>{p.kind}</Badge></Td>
              <Td><Link href={`/super-admin/businesses/${p.tenantId}`} className="hover:text-ink">{p.business}</Link></Td>
              <Td><Badge tone={/^active$/i.test(p.status) ? "green" : /suspend/i.test(p.status) ? "red" : "amber"}>{p.status || "—"}</Badge></Td>
              <Td>{p.lastLoginAt !== undefined ? ago(p.lastLoginAt) : "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
