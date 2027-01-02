"use client";

// One batch: a small header with its actions, one row of figures that filters the list, and the list.
// Opened from one of its vouchers (?voucher=CODE), that voucher comes first with its own actions.

import { agentVouchersHref, useHolderName } from "@/components/dashboard/vouchers/voucherSide";
import { use, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/components/shared/useAppRouter";
import dynamic from "next/dynamic";
import { Printer } from "lucide-react";

import { dateTimeText } from "@/lib/dates";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import { localizeAmountString } from "@/components/dashboard/shared/currency";
import { BatchActions } from "@/components/dashboard/vouchers/BatchActions";
import { BatchFigures, batchGroupOf, BatchHeader, BatchSalesDetails, type BatchGroup } from "@/components/dashboard/vouchers/BatchOverview";
import { BatchBalancePanel } from "@/components/dashboard/vouchers/BatchBalance";
import { BatchSignal } from "@/components/dashboard/signal/RouterSignalTab";
import { OpenedVoucher } from "@/components/dashboard/vouchers/OpenedVoucher";
import { VoucherPrintPreview } from "@/components/dashboard/vouchers/VoucherPrintPreview";
import { useCodeText, useVoucherRights } from "@/components/dashboard/vouchers/voucherRights";
import { usePortal } from "@/components/shared/portalView";
import { VouchersTable } from "@/components/dashboard/vouchers/VouchersTable";

// Only needed for "Create more vouchers", so it is loaded when that is chosen.
const GenerateVouchersModal = dynamic(
  () => import("@/components/dashboard/vouchers/GenerateVouchersModal").then((m) => m.GenerateVouchersModal),
  { ssr: false },
);

export default function VoucherBatchPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = use(params);
  const router = useRouter();
  const rights = useVoucherRights();
  const portal = usePortal();
  const openedCode = useSearchParams().get("voucher")?.toLowerCase();
  const { findBatch, setBatchPrintDesign, routers, businessLocations, vouchers, agents, deleteVoucher } = useDashboard();
  const { holders, nameOf } = useHolderName();
  const batch = findBatch(batchId);
  const [filter, setFilter] = useState<BatchGroup>("all");
  const { shown } = useCodeText();
  const [printing, setPrinting] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  if (!batch) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <NotFoundCard message="This voucher batch may have been deleted." backHref="/dashboards/vouchers" />
      </div>
    );
  }

  // A batch is the business's or one agent's. In an older one with a voucher given away on its own, only the main side shows.
  const inBatch = vouchers.filter((v) => v.batchId === batch.id);
  const ownOnes = inBatch.filter((v) => !holders(v).length);
  const mine = ownOnes.length ? ownOnes : inBatch;
  const holder = mine.length && !ownOnes.length ? holders(mine[0]) : [];
  const listHref = holder.length ? agentVouchersHref(holder.length === 1 ? holder[0] : "") : "/dashboards/vouchers";
  const opened = openedCode && shown ? mine.find((v) => v.code.toLowerCase() === openedCode) : undefined;
  const listed = mine.filter((v) => v !== opened && (filter === "all" || batchGroupOf(v) === filter));

  const site = businessLocations.find((s) => {
    const ips = routers.filter((r) => r.siteId === s.id).map((r) => r.ip);
    return ips.length > 0 && ips.length === batch.routerIps.length && ips.every((ip) => batch.routerIps.includes(ip));
  });
  const where = site ? site.name : batch.routerIps.map((ip) => routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip).join(", ");
  const maker = agents.find((a) => a.id === batch.agentId)?.name;

  return (
    <section className="mx-auto w-full max-w-6xl">
      {printing && (
        <VoucherPrintPreview
          wholeBatches
          title={`Print ${batch.reference}`}
          items={mine.map((v) => ({ code: v.code, password: v.password, packageName: batch.packageName, price: localizeAmountString(batch.price) }))}
          initialDesign={batch.printDesign}
          onDesignChange={(design) => setBatchPrintDesign(batch.id, design)}
          onClose={() => setPrinting(false)}
        />
      )}

      <div className="print:hidden">
        <BatchHeader batch={batch} backHref={listHref} details={[holder.length > 0 && `Agent: ${holder.map(nameOf).join(", ")}${batch.givenAtMs ? `, given ${dateTimeText(batch.givenAtMs)}` : ""}`, batch.packageName, !batch.isGiveaway && batch.price && `${localizeAmountString(batch.price)} each`, where, `made ${batch.createdAtMs ? dateTimeText(batch.createdAtMs) : batch.createdAt}${maker && !portal ? ` by ${maker}` : ""}`]}>
          {rights.print && <button type="button" data-testid="batch-print" disabled={!mine.length} onClick={() => setPrinting(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50"><Printer size={15} /> Print or PDF</button>}
          <BatchActions batches={[batch]} vouchers={mine} onCreateMore={() => setGenerateOpen(true)} onDone={() => router.push(listHref)} />
        </BatchHeader>

        {opened && <OpenedVoucher key={opened.code} voucher={opened} wholeBatchHref={`/dashboards/vouchers/batch/${encodeURIComponent(batch.id)}`} onDelete={deleteVoucher} />}

        <BatchFigures batch={batch} vouchers={mine} filter={filter} onFilter={setFilter} />
        <BatchSalesDetails batch={batch} vouchers={mine} />
        <BatchBalancePanel batchId={batch.id} />
        {mine.some((v) => v.activatedAtMs || v.usedAtMs) && <BatchSignal batchId={batch.id} />}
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
