"use client";

// The agent's voucher list prints through the same preview as everywhere else
// (components/dashboard/vouchers/VoucherPrintPreview): pick a design, check the cards numbered
// 1, 2, 3 …, then print. Render it with the items to print; onDone closes it.

import type { PrintDesignId } from "@/components/dashboard/vouchers/VoucherCardPreview";
import { VoucherPrintPreview } from "@/components/dashboard/vouchers/VoucherPrintPreview";

export type PrintItem = {
  code: string;
  password: string | null;
  packageName: string;
  price: string;
  design: string;
};

export function VoucherPrintSheet({
  items,
  businessName,
  onDone,
}: {
  items: PrintItem[];
  businessName?: string;
  onDone: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <VoucherPrintPreview
      items={items.map(({ code, password, packageName, price }) => ({ code, password, packageName, price }))}
      businessName={businessName}
      initialDesign={(items[0].design as PrintDesignId) ?? "classic-card"}
      onClose={onDone}
    />
  );
}
