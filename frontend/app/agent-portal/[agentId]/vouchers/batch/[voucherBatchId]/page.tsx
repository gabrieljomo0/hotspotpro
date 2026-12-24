"use client";
import { voucherState } from "@/components/dashboard/vouchers/usedUp";
import { voucherBusinessName } from "@/components/dashboard/shared/types";
import { VoucherPrintPreview } from "@/components/dashboard/vouchers/VoucherPrintPreview";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";

import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Download,
  Printer,
  Eye,
  Plus,
  Check,
  Ticket,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";

import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import {
  VoucherCardPreview,
  PRINT_DESIGNS,
  normalizeDesign,
  type PrintDesignId,
} from "@/components/dashboard/vouchers/VoucherCardPreview";
import { BatchSalesPanel } from "@/components/dashboard/vouchers/BatchSalesPanel";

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
  const { findBatch, setBatchPrintDesign, branding, vouchers } = useDashboard();
  const showCodes = useShowVoucherCodes();
  const [previewDesign, setPreviewDesign] = useState<PrintDesignId | null>(null);
  const [printMode, setPrintMode] = useState<null | "preview" | "print">(null);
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
          (found.agentId === agent.id ||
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
        const availableCount = batchVouchers.filter((v) => v.status === "Available").length;
        const usedCount = batchVouchers.filter((v) => v.status === "Used").length;
        const expiredCount = batchVouchers.filter((v) => v.status === "Expired").length;
        const design = normalizeDesign(previewDesign ?? batch.printDesign);
        const sampleCode = batch.codes?.[0] ?? "------";
        const samplePassword = batchVouchers[0]?.password ?? null;
        const canGenerate =
          settingsOf(agent).allowCreateVouchers &&
          (agent.permissions["voucher.generate"] === "Allowed" || agent.permissions["voucher.sell"] === "Allowed");
        const canPrint = agent.permissions["voucher.print"] === "Allowed";

        function selectDesign(id: PrintDesignId) {
          setBatchPrintDesign(batch!.id, id);
          setPreviewDesign(id);
        }

        return (
          <section>
            {printMode && (
              <VoucherPrintPreview
                title={`Print ${batch.reference}`}
                items={batchVouchers.map((v) => ({ code: v.code, password: v.password, packageName: batch.packageName, price: localizeAmountString(batch.price) }))}
                businessName={voucherBusinessName(branding)}
                initialDesign={design}
                onDesignChange={selectDesign}
                printNow={printMode === "print"}
          onClose={() => setPrintMode(null)}
              />
            )}

            <div className="print:hidden">
              <div className="mb-6 rounded-2xl bg-primary p-6 md:p-8">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
                  <div className="text-white">
                    <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-white">
                      <Ticket size={14} />
                      Voucher Batch
                    </p>
                    <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{batch.reference}</h1>
                    <p className="mt-1 text-sm text-white">
                      {batch.count} vouchers · {batch.packageName} · {batch.createdAt}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {canGenerate && (
                      <button
                        type="button"
                        onClick={() => setGenerateOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl border-2 border-white bg-primary px-5 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
                      >
                        <Plus size={16} />
                        Create More Vouchers
                      </button>
                    )}
                    {canPrint && (
                      <>
                        <button
                          type="button"
                          data-testid="batch-preview"
                          onClick={() => setPrintMode("preview")}
                          className="inline-flex items-center gap-2 rounded-xl bg-surface px-5 py-3 text-sm font-bold text-ink shadow-lg transition hover:bg-slate-100"
                        >
                          <Eye size={16} />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintMode("print")}
                          className="inline-flex items-center gap-2 rounded-xl bg-surface px-5 py-3 text-sm font-bold text-ink shadow-lg transition hover:bg-slate-100"
                        >
                          <Download size={16} />
                          Download PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintMode("print")}
                          className="inline-flex items-center gap-2 rounded-xl border-2 border-white bg-primary px-5 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
                        >
                          <Printer size={16} />
                          Print
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <BatchSalesPanel batch={batch} />

              <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border-2 bg-surface p-5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                    <Ticket size={13} />
                    Total
                  </p>
                  <p className="mt-1 text-2xl font-black text-ink">{batchVouchers.length}</p>
                </div>
                <div className="rounded-2xl border-2 bg-surface p-5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                    <CheckCircle2 size={13} />
                    Available
                  </p>
                  <p className="mt-1 text-2xl font-black text-ink">{availableCount}</p>
                </div>
                <div className="rounded-2xl border-2 border-slate-300 bg-slate-100 p-5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Clock size={13} />
                    Used
                  </p>
                  <p className="mt-1 text-2xl font-black text-ink">{usedCount}</p>
                </div>
                <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-red-700">
                    <XCircle size={13} />
                    Expired
                  </p>
                  <p className="mt-1 text-2xl font-black text-ink">{expiredCount}</p>
                </div>
              </div>

              {canPrint && (
                <div className="mb-6 overflow-hidden rounded-2xl bg-surface shadow-sm">
                  <div className="border-b px-5 py-4">
                    <p className="text-sm font-bold text-ink">Voucher Design</p>
                    <p className="text-xs text-muted">Pick a layout — the preview below updates instantly.</p>
                  </div>
                  <div className="flex gap-3 overflow-x-auto border-b bg-soft-2 px-5 py-4">
                    {PRINT_DESIGNS.map((option) => {
                      const isSelected = design === option.id;
                      return (
                        <button
                          type="button"
                          key={option.id}
                          onClick={() => selectDesign(option.id)}
                          className={`relative w-44 shrink-0 rounded-xl border-2 p-3 text-left transition hover:shadow-md ${ isSelected ? "border-focus bg-surface shadow-md" : "border-line bg-surface" }`}
                        >
                          {isSelected && (
                            <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-on-primary">
                              <Check size={11} />
                            </span>
                          )}
                          <p className="text-sm font-bold text-ink">{option.name}</p>
                          <p className="mt-1 text-[11px] leading-snug text-muted">{option.description}</p>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col items-center gap-4 p-8">
                    <VoucherCardPreview
                      design={design}
                      code={sampleCode}
                      password={samplePassword}
                      packageName={batch.packageName}
                      price={localizeAmountString(batch.price)}
                      businessName={voucherBusinessName(branding)}
                    />
                  </div>
                </div>
              )}

              <div className="overflow-hidden rounded-2xl bg-surface shadow-sm">
                <div className="border-b bg-primary px-5 py-4">
                  <h3 className="text-base font-bold text-white">All Vouchers in This Batch</h3>
                  <p className="text-xs text-white">{batchVouchers.length} codes total</p>
                </div>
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
                      {batchVouchers.map((v) => (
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

              <Link
                href={`/agent-portal/${agentId}/vouchers`}
                className="mt-4 inline-block text-sm font-semibold text-muted hover:text-ink-2"
              >
                ← Back to Vouchers
              </Link>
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
