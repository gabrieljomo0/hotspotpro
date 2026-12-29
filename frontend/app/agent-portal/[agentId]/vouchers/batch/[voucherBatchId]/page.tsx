"use client";
import { madeByAgent } from "@/components/dashboard/agents/agentOwns";
import { dateTimeText } from "@/lib/dates";
import { voucherState } from "@/components/dashboard/vouchers/usedUp";
import { VoucherPrintPreview } from "@/components/dashboard/vouchers/VoucherPrintPreview";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Pencil, Plus, Printer } from "lucide-react";

import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { RenameBatch } from "@/components/dashboard/vouchers/RenameBatch";
import { BatchBalancePanel } from "@/components/dashboard/vouchers/BatchBalance";
import { BatchFigures, batchGroupOf, BatchHeader, BatchSalesDetails, type BatchGroup } from "@/components/dashboard/vouchers/BatchOverview";

const AgentGenerateVouchersModal = dynamic(
  () => import("@/components/agent-portal/AgentGenerateVouchersModal").then((m) => m.AgentGenerateVouchersModal),
  { ssr: false },
);

export default function AgentVoucherBatchPage({
  params,
}: {
  params: Promise<{ agentId: string; voucherBatchId: string }>;
}) {
  const { agentId, voucherBatchId } = use(params);
  const router = useRouter();
  const { findBatch, setBatchPrintDesign, vouchers } = useDashboard();
  const showCodes = useShowVoucherCodes();
  const [filter, setFilter] = useState<BatchGroup>("all");
  const [printing, setPrinting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="voucher.view"
      featureLabel="Vouchers"
      render={(agent) => {
        const found = findBatch(voucherBatchId);
        // Agents can only open batches they made, or that admin pushed to them
        // (and only if they're allowed to see admin-pushed vouchers).
        const batch =
          found &&
          (madeByAgent(found, agent.id) ||
            (agent.permissions["voucher.viewAssignedByAdmin"] === "Allowed" &&
              found.assignedAgentIds.includes(agent.id)))
            ? found
            : undefined;

        if (!batch) {
          return (
            <div className="rounded-2xl bg-surface p-10 text-center text-sm text-faint">
              This voucher batch may have been removed.
            </div>
          );
        }

        const batchVouchers = vouchers.filter((v) => v.batchId === batch.id);
        const listed = batchVouchers.filter((v) => filter === "all" || batchGroupOf(v) === filter);
        const canGenerate =
          settingsOf(agent).allowCreateVouchers &&
          (agent.permissions["voucher.generate"] === "Allowed" || agent.permissions["voucher.sell"] === "Allowed");
        const canPrint = agent.permissions["voucher.print"] === "Allowed";

        return (
          <section>
            {naming && <RenameBatch batch={batch} onClose={() => setNaming(false)} />}
            {printing && (
              <VoucherPrintPreview
                wholeBatches
                title={`Print ${batch.reference}`}
                items={batchVouchers.map((v) => ({ code: v.code, password: v.password, packageName: batch.packageName, price: localizeAmountString(batch.price) }))}
                initialDesign={batch.printDesign}
                onDesignChange={(design) => setBatchPrintDesign(batch.id, design)}
                onClose={() => setPrinting(false)}
              />
            )}

            <div className="print:hidden">
              <BatchHeader batch={batch} backHref={`/agent-portal/${agentId}/vouchers`} details={[batch.packageName, !batch.isGiveaway && `${localizeAmountString(batch.price)} each`, `made ${batch.createdAtMs ? dateTimeText(batch.createdAtMs) : batch.createdAt}`]}>
                <button type="button" data-testid="batch-rename" onClick={() => setNaming(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-soft"><Pencil size={15} /> Edit name</button>
                {canPrint && (
                  <button type="button" data-testid="batch-print" onClick={() => setPrinting(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-bold text-on-primary hover:bg-primary-hover"><Printer size={15} /> Print or PDF</button>
                )}
                {canGenerate && (
                  <button type="button" onClick={() => setGenerateOpen(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink-2 hover:bg-soft"><Plus size={15} /> Create more</button>
                )}
              </BatchHeader>

              <BatchFigures batch={batch} vouchers={batchVouchers} filter={filter} onFilter={setFilter} />
              <BatchSalesDetails batch={batch} vouchers={vouchers} />
              <BatchBalancePanel batchId={batch.id} />

              <div className="overflow-hidden rounded-2xl bg-surface shadow-sm">
                <h2 className="border-b border-line px-4 py-3 text-sm font-bold text-ink">{listed.length} voucher{listed.length === 1 ? "" : "s"}</h2>
                <div className="max-h-[480px] overflow-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="sticky top-0 bg-soft-2 text-xs text-muted">
                      <tr>
                        <th className="px-4 py-3">Code{batch.loginMethod === "credentials" ? " (User)" : ""}</th>
                        {batch.loginMethod === "credentials" && <th className="px-4 py-3">Password</th>}
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Redeemed By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {listed.map((v) => (
                        <tr key={v.code} className="hover:bg-soft-2">
                          <td className="px-4 py-3 font-mono text-xs text-ink">{showCodes ? v.code : maskCode(v.code)}</td>
                          {batch.loginMethod === "credentials" && (
                            <td className="px-4 py-3 font-mono text-xs text-ink-2">{showCodes ? v.password : maskCode(v.password ?? "")}</td>
                          )}
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ background: voucherState(v).color }} />
                              {voucherState(v).label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-ink-2">{v.redeemerPhone ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {canGenerate && (
              <AgentGenerateVouchersModal
                open={generateOpen}
                agent={agent}
                onClose={() => setGenerateOpen(false)}
                onGenerated={(batchId) => {
                  setGenerateOpen(false);
                  router.push(`/agent-portal/${agentId}/vouchers/batch/${batchId}`);
                }}
              />
            )}
          </section>
        );
      }}
    />
  );
}
