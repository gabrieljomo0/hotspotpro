"use client";

// Assign vouchers in bulk: pick a group of vouchers with a few filters, then do one thing to them:
// give them to agents, move them into a batch, or switch their package.

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightLeft, Building2, Layers, UserCheck } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { GroupBox, SectionHead } from "@/components/dashboard/packages/formBits";
import { PeriodPicker, newPeriod, selBounds, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import type { VoucherStatus } from "@/components/dashboard/shared/types";

type Action = "agents" | "batch" | "package";

const smallSelect = "h-9 rounded-lg border border-line bg-surface px-2 text-sm font-semibold text-ink outline-none focus:border-focus";
const smallInput = "h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-focus";

export default function BulkAssignPage() {
  const { vouchers, packages, voucherBatches, bulkAssignVouchersToBatch, bulkUpdateVoucherPackage, bulkAssignVouchersToAgents, agents, routers, businessLocations } =
    useDashboard();

  const [packageFilter, setPackageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | VoucherStatus>("Available");
  const [createdPeriod, setCreatedPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const [batchFilter, setBatchFilter] = useState("");
  const [skipGiveaways, setSkipGiveaways] = useState(true);
  const [skipOnline, setSkipOnline] = useState(true);
  const [limit, setLimit] = useState("");

  const [action, setAction] = useState<Action>("agents");
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [batchName, setBatchName] = useState("");
  const [takeOutOfBatch, setTakeOutOfBatch] = useState(false);
  const [newPackageName, setNewPackageName] = useState("");

  const matching = useMemo(() => {
    const bounds = createdPeriod.id !== "all" ? selBounds(createdPeriod, nowMs) : null;
    return vouchers.filter((v) => {
      if (packageFilter && v.packageName !== packageFilter) return false;
      if (statusFilter !== "All" && v.status !== statusFilter) return false;
      if (batchFilter && voucherBatches.find((b) => b.id === v.batchId)?.reference !== batchFilter) return false;
      if (skipGiveaways && v.saleType === "Giveaway") return false;
      if (skipOnline && v.saleType === "Online") return false;
      if (bounds) {
        const t = new Date(v.generatedAt).getTime();
        if (t < bounds.start || t >= bounds.end) return false;
      }
      return true;
    });
  }, [vouchers, packageFilter, statusFilter, batchFilter, skipGiveaways, skipOnline, createdPeriod, nowMs, voucherBatches]);

  const count = limit ? Math.min(Math.max(1, Number(limit) || 1), matching.length) : matching.length;
  const codes = () => matching.slice(0, count).map((v) => v.code);

  // Agents (not the owner) grouped by the site of their router.
  const fieldAgents = agents.filter((a) => !a.isDefault);
  const siteOf = (ip: string | null) => routers.find((r) => r.ip === ip)?.siteId;
  const agentGroups = [
    ...businessLocations.map((s) => ({ key: s.id, name: s.name, list: fieldAgents.filter((a) => siteOf(a.routerIp) === s.id) })),
    { key: "none", name: "No site", list: fieldAgents.filter((a) => !businessLocations.some((s) => s.id === siteOf(a.routerIp))) },
  ].filter((g) => g.list.length > 0);

  const ready =
    count > 0 &&
    (action === "agents" ? selectedAgentIds.length > 0 : action === "batch" ? takeOutOfBatch || !!batchName.trim() : !!newPackageName);

  function apply() {
    if (!ready) return;
    if (action === "agents") {
      bulkAssignVouchersToAgents(codes(), selectedAgentIds);
      setSelectedAgentIds([]);
    } else if (action === "batch") {
      bulkAssignVouchersToBatch(codes(), takeOutOfBatch ? null : batchName.trim());
      setBatchName("");
      setTakeOutOfBatch(false);
    } else {
      bulkUpdateVoucherPackage(codes(), newPackageName);
      setNewPackageName("");
    }
    setLimit("");
  }

  const actionLabel =
    action === "agents" ? `Give ${count} to agents` : action === "batch" ? (takeOutOfBatch ? `Take ${count} out of their batch` : `Move ${count} to batch`) : `Switch ${count} to new package`;

  return (
    <section className="mx-auto w-full max-w-4xl">
      <BackLink fallbackHref="/dashboards/vouchers" />

      <div className="space-y-4">
        <GroupBox must testId="assign-which" note="Choose which vouchers.">
          <section className="space-y-3 py-4">
            <SectionHead
              step={1}
              must
              title="Which vouchers"
              info="Pick a group of vouchers, then do one thing to all of them at once: give them to agents, move them into a batch, or switch them to another package. No codes are changed or reprinted."
              right={
                <span className="flex items-start gap-2" data-testid="assign-created">
                  <span className="pt-1.5 text-sm font-semibold text-ink-2">Created</span>
                  <PeriodPicker value={createdPeriod} onChange={setCreatedPeriod} nowMs={nowMs} align="end" testId="bulk-created-period" inline />
                </span>
              }
            />
            <div className="grid gap-3 sm:grid-cols-3" data-testid="assign-row-1">
              <Field label="Package">
                <select aria-label="Package" value={packageFilter} onChange={(e) => setPackageFilter(e.target.value)} className={smallSelect}>
                  <option value="">All packages</option>
                  {packages.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "All" | VoucherStatus)} className={smallSelect}>
                  <option value="Available">Available (not used yet)</option>
                  <option value="Used">Used</option>
                  <option value="Expired">Expired</option>
                  <option value="All">Any status</option>
                </select>
              </Field>
              <Field label="Batch">
                <select aria-label="Batch" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className={smallSelect}>
                  <option value="">Any batch</option>
                  {voucherBatches
                    .filter((b) => !b.hiddenFromAdmin)
                    .map((b) => (
                      <option key={b.id} value={b.reference}>
                        {b.reference}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2" data-testid="assign-row-2">
              <Field label="Leave out" info="Giveaways and vouchers already paid for online are usually left alone.">
                <label className="inline-flex items-center gap-1.5 text-sm text-ink-2">
                  <input type="checkbox" checked={skipGiveaways} onChange={(e) => setSkipGiveaways(e.target.checked)} className="h-4 w-4 accent-focus" />
                  Giveaways
                </label>
                <label className="inline-flex items-center gap-1.5 text-sm text-ink-2">
                  <input type="checkbox" checked={skipOnline} onChange={(e) => setSkipOnline(e.target.checked)} className="h-4 w-4 accent-focus" />
                  Online sales
                </label>
              </Field>
              <Field label="How many" info="Leave empty to use every voucher that matches.">
                <input
                  type="number"
                  min={1}
                  aria-label="How many"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  placeholder="All"
                  className={`${smallInput} w-24`}
                />
              </Field>
            </div>
            <p data-testid="assign-count" className="rounded-xl bg-surface px-3 py-2 text-sm text-ink-2">
              <b className="text-xl font-black text-ink">{count}</b> voucher{count === 1 ? "" : "s"} picked
              {count < matching.length && <span className="text-muted"> (of {matching.length} that match)</span>}
            </p>
          </section>

          <section className="space-y-3 py-4">
            <SectionHead step={2} must title="What to do" />
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["agents", "Give to agents", UserCheck],
                  ["batch", "Move to a batch", Layers],
                  ["package", "Change package", ArrowRightLeft],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={action === key}
                  data-testid={`assign-action-${key}`}
                  onClick={() => setAction(key)}
                  className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left text-sm font-bold transition ${
                    action === key ? "border-focus bg-surface text-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong"
                  }`}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </div>

            {action === "agents" && (
              <div data-testid="assign-agents">
                <p className="mb-2 flex items-center gap-1 text-sm font-semibold text-ink-2">
                  Agents
                  <InfoTip label="About giving to agents">
                    Agents get the batches these vouchers are in, but only batches on their own router. They then see and sell them from
                    their dashboard.
                  </InfoTip>
                </p>
                {fieldAgents.length === 0 ? (
                  <p className="text-sm text-faint">
                    No agents yet.{" "}
                    <Link href="/dashboards/agents" className="font-semibold text-ink underline">
                      Add an agent
                    </Link>
                  </p>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-2.5">
                    {agentGroups.map((g) => {
                      const ids = g.list.map((a) => a.id);
                      const all = ids.every((id) => selectedAgentIds.includes(id));
                      return (
                        <div key={g.key}>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-2">
                              <Building2 size={11} />
                              {g.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedAgentIds((c) => (all ? c.filter((id) => !ids.includes(id)) : [...new Set([...c, ...ids])]))}
                              className="text-[11px] font-semibold text-ink hover:underline"
                            >
                              {all ? "Unselect" : "Select all"}
                            </button>
                          </div>
                          <div className="grid gap-1 sm:grid-cols-2">
                            {g.list.map((a) => (
                              <label key={a.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm text-ink-2 hover:bg-soft">
                                <input
                                  type="checkbox"
                                  checked={selectedAgentIds.includes(a.id)}
                                  onChange={() => setSelectedAgentIds((c) => (c.includes(a.id) ? c.filter((x) => x !== a.id) : [...c, a.id]))}
                                  className="h-4 w-4 accent-focus"
                                />
                                <span className="truncate">
                                  {a.name}
                                  <span className="ml-1 text-xs text-faint">{routers.find((r) => r.ip === a.routerIp)?.name.split(" (")[0] ?? "no router"}</span>
                                </span>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {action === "batch" && (
              <div className="space-y-2" data-testid="assign-batch">
                <Row label="Batch name" info="Type a batch that exists to add them to it, or a new name to start a new batch.">
                  <input
                    aria-label="Batch name"
                    list="assign-batch-names"
                    value={batchName}
                    disabled={takeOutOfBatch}
                    onChange={(e) => setBatchName(e.target.value)}
                    placeholder="e.g. Ben-Week1"
                    className={`${smallInput} w-full max-w-xs disabled:bg-soft`}
                  />
                  <datalist id="assign-batch-names">
                    {voucherBatches
                      .filter((b) => !b.hiddenFromAdmin)
                      .map((b) => (
                        <option key={b.id} value={b.reference} />
                      ))}
                  </datalist>
                </Row>
                <Row label="">
                  <label className="inline-flex items-center gap-1.5 text-sm text-ink-2">
                    <input type="checkbox" checked={takeOutOfBatch} onChange={(e) => setTakeOutOfBatch(e.target.checked)} className="h-4 w-4 accent-focus" />
                    Take them out of their batch instead
                  </label>
                </Row>
              </div>
            )}

            {action === "package" && (
              <Row label="New package" info="The vouchers keep their codes but follow the new package's time, data and speed. Routers are updated.">
                <select aria-label="New package" data-testid="assign-package" value={newPackageName} onChange={(e) => setNewPackageName(e.target.value)} className={smallSelect}>
                  <option value="">Choose a package</option>
                  {packages.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name} · {localizeAmountString(p.price)}
                    </option>
                  ))}
                </select>
              </Row>
            )}
          </section>
        </GroupBox>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="assign-apply"
            onClick={apply}
            disabled={!ready}
            className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {actionLabel}
          </button>
          <Link href="/dashboards/vouchers" className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft">
            Cancel
          </Link>
        </div>
      </div>
    </section>
  );
}

function Row({ label, info, children }: { label: string; info?: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <span className="flex items-center gap-1 text-sm font-semibold text-ink-2">
        {label}
        {info && <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip>}
      </span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** Label on top, control under it, so several sit side by side on one line. */
function Field({ label, info, children }: { label: string; info?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-1 text-sm font-semibold text-ink-2">
        {label}
        {info && <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip>}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-3 [&>select]:w-full">{children}</div>
    </div>
  );
}
