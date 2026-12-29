import type { VoucherBatch } from "../shared/types";

export const BATCH_NAME_MAX = 60;
const clean = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, BATCH_NAME_MAX);

/** Another batch already has this name (vouchers are put into a batch by its name, so two may not share one). */
export const batchNameTaken = (batches: VoucherBatch[], name: string, except?: string) =>
  batches.some((b) => b.id !== except && (b.reference ?? "").toLowerCase() === clean(name).toLowerCase());

/** The name as typed, with a number behind it when it is taken. Empty: a name made from the date. */
export function newBatchName(batches: VoucherBatch[], typed: string): string {
  const name = clean(typed);
  if (!name) return `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  let free = name;
  for (let n = 2; batchNameTaken(batches, free); n += 1) free = `${name.slice(0, BATCH_NAME_MAX - 5)} ${n}`;
  return free;
}
export { clean as cleanBatchName };
