"use client";

// One batch: a small header with its actions, one row of figures that filters the list, and the list.
// Opened from one of its vouchers (?voucher=CODE), that voucher comes first with its own actions.

import { use, useState } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Printer } from "lucide-react";

import { saveCsv } from "@/lib/csv";
import { dateTimeText } from "@/lib/dates";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { voucherBusinessName } from "@/components/dashboard/shared/types";
import { BatchActions } from "@/components/dashboard/vouchers/BatchActions";
import { BatchFigures, batchGroupOf, BatchHeader, BatchSalesDetails, type BatchGroup } from "@/components/dashboard/vouchers/BatchOverview";
import { OpenedVoucher } from "@/components/dashboard/vouchers/OpenedVoucher";
import { voucherState } from "@/components/dashboard/vouchers/usedUp";
import { VoucherPrintPreview } from "@/components/dashboard/vouchers/VoucherPrintPreview";
import { VouchersTable } from "@/components/dashboard/vouchers/VouchersTable";

// Only needed for "Create more vouchers", so it is loaded when that is chosen.
const GenerateVouchersModal = dynamic(
  () => import("@/components/dashboard/vouchers/GenerateVouchersModal").then((m) => m.GenerateVouchersModal),
  { ssr: false },
);

export default function VoucherBatchPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = use(params);
  const openedCode = useSearchParams().get("voucher")?.toLowerCase();
  const { findBatch, setBatchPrintDesign, branding, routers, businessLocations, vouchers, agents, deleteVoucher } = useDashboard();
  const batch = findBatch(batchId);
  const [filter, setFilter] = useState<BatchGroup>("all");
  const [printing, setPrinting] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  if (!batch) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <NotFoundCard message="This voucher batch may have been deleted." backHref="/dashboards/vouchers" />
      </div>
    );
  }

  const mine = vouchers.filter((v) => v.batchId === batch.id);
  const opened = openedCode ? mine.find((v) => v.code.toLowerCase() === openedCode) : undefined;
  const listed = mine.filter((v) => v !== opened && (filter === "all" || batchGroupOf(v) === filter));

  const site = businessLocations.find((s) => {
    const ips = routers.filter((r) => r.siteId === s.id).map((r) => r.ip);
    return ips.length > 0 && ips.length === batch.routerIps.length && ips.every((ip) => batch.routerIps.includes(ip));
  });
  const where = site ? site.name : batch.routerIps.map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip).join(", ");
  const maker = agents.find((a) => a.id === batch.agentId)?.name;

  // Numbered list of every voucher in the batch.
  function downloadCsv() {
    saveCsv(`${batch!.reference || "vouchers"}.csv`, [
      ["No.", "Voucher Code", "Password", "Package", "Status"],
      ...mine.map((v, index) => [index + 1, v.code, v.password ?? "", batch!.packageName, voucherState(v).label]),
    ]);
  }

  return (
    <section className="mx-auto w-full max-w-6xl">
      {printing && (
        <VoucherPrintPreview
          title={`Print ${batch.reference}`}
          items={mine.map((v) => ({ code: v.code, password: v.password, packageName: batch.packageName, price: localizeAmountString(batch.price) }))}
          businessName={voucherBusinessName(branding)}
          initialDesign={batch.printDesign}
          onDesignChange={(design) => setBatchPrintDesign(batch.id, design)}
          onClose={() => setPrinting(false)}
        />
      )}

      <div className="print:hidden">
        <BatchHeader batch={batch} backHref="/dashboards/vouchers" details={[batch.packageName, !batch.isGiveaway && batch.price && `${localizeAmountString(batch.price)} each`, where, `made ${batch.createdAtMs ? dateTimeText(batch.createdAtMs) : batch.createdAt}${maker ? ` by ${maker}` : ""}`]}>
          <button type="button" data-testid="batch-print" disabled={!mine.length} onClick={() => setPrinting(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"><Printer size={15} /> Print or PDF</button>
          <BatchActions batch={batch} vouchers={mine} onCreateMore={() => setGenerateOpen(true)} onDownload={downloadCsv} />
        </BatchHeader>

        {opened && <OpenedVoucher key={opened.code} voucher={opened} wholeBatchHref={`/dashboards/vouchers/batch/${encodeURIComponent(batch.id)}`} onDelete={deleteVoucher} />}

        <BatchFigures batch={batch} vouchers={mine} filter={filter} onFilter={setFilter} />
        <BatchSalesDetails batch={batch} compare />
        <VouchersTable key={filter} vouchers={listed} onDelete={deleteVoucher} inBatch title={opened ? `${listed.length} other voucher${listed.length === 1 ? "" : "s"} in this batch` : undefined} />
      </div>

      <GenerateVouchersModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        appendToBatchId={batch.id}
        initialPackageName={batch.packageName}
        initialRouterIps={batch.routerIps}
        onGenerated={() => setGenerateOpen(false)}
      />
    </section>
  );
}
