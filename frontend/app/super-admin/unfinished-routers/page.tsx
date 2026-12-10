"use client";

// Router adds that were started but never finished, in every business: the owner filled in the details
// (or got the MikroTik setup command) but the router never reported back / the device was never saved.
// Use it to follow up with businesses that got stuck adding their first router.

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { Badge, Card, Loading, Table, Td, ago, inputClass, useApi } from "../ui";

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

const STAGE = {
  details: { label: "Filling in details", tone: "grey" as const, help: "Never reached the setup command / never saved" },
  command: { label: "Waiting for router", tone: "amber" as const, help: "Setup command shown; the router has not finished" },
};

export default function UnfinishedRoutersPage() {
  const { data, error } = useApi<{ setups: Setup[] }>("/api/super/router-setups");
  const [query, setQuery] = useState("");
  const [vendor, setVendor] = useState("all");
  const [stage, setStage] = useState("all");

  const all = data?.setups ?? [];
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (s) =>
        (vendor === "all" || s.vendor === vendor) &&
        (stage === "all" || s.stage === stage) &&
        (!q || `${s.name} ${s.business} ${s.owner?.name ?? ""} ${s.owner?.email ?? ""} ${s.site}`.toLowerCase().includes(q)),
    );
  }, [all, query, vendor, stage]);
  if (!data) return <Loading error={error} />;

  const businesses = new Set(all.map((s) => s.tenantId)).size;
  const waiting = all.filter((s) => s.stage === "command").length;

  return (
    <>
      <h1 className="mb-1 text-3xl font-bold tracking-tight">Unfinished routers</h1>
      <p className="mb-6 text-sm text-muted">
        Routers a business started adding but did not finish. They stay here until the router connects or the business removes the setup.
      </p>

      <div className="mb-4 grid grid-cols-3 gap-3" data-testid="unfinished-summary">
        <Stat label="Unfinished setups" value={all.length} />
        <Stat label="Businesses affected" value={businesses} />
        <Stat label="Waiting for the router" value={waiting} />
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by router, business, owner or site" className={`${inputClass} pl-9`} />
        </div>
        <select value={vendor} onChange={(e) => setVendor(e.target.value)} className={`${inputClass} w-auto`}>
          <option value="all">All brands</option>
          <option value="MikroTik">MikroTik</option>
          <option value="Ruijie">Ruijie</option>
        </select>
        <select value={stage} onChange={(e) => setStage(e.target.value)} className={`${inputClass} w-auto`}>
          <option value="all">Any stage</option>
          <option value="details">Filling in details</option>
          <option value="command">Waiting for router</option>
        </select>
      </div>

      <Card>
        <Table head={["Router", "Brand", "Stopped at", "Business", "Owner", "Started", "Last change"]} empty={rows.length ? undefined : all.length ? "Nothing matches." : "No unfinished router setups. Every router that was started has connected."}>
          {rows.map((s) => (
            <tr key={`${s.tenantId}-${s.token}`} data-testid="unfinished-row">
              <Td className="font-semibold text-ink">
                {s.name || <span className="text-faint">No name yet</span>}
                {s.site && <span className="block text-xs font-normal text-muted">Site: {s.site}</span>}
              </Td>
              <Td>{s.vendor}</Td>
              <Td>
                <span title={STAGE[s.stage].help}>
                  <Badge tone={STAGE[s.stage].tone}>{STAGE[s.stage].label}</Badge>
                </span>
              </Td>
              <Td>
                <Link href={`/super-admin/businesses/${s.tenantId}`} className="font-semibold text-ink hover:underline">{s.business}</Link>
              </Td>
              <Td>
                {s.owner ? (
                  <>
                    {s.owner.name || "—"}
                    <span className="block text-xs text-muted">{s.owner.email}</span>
                  </>
                ) : "—"}
              </Td>
              <Td>{s.startedAtMs ? ago(new Date(s.startedAtMs).toISOString()) : "—"}</Td>
              <Td>{s.updatedAtMs ? ago(new Date(s.updatedAtMs).toISOString()) : "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="text-2xl font-black tabular-nums text-ink">{value}</p>
    </div>
  );
}
