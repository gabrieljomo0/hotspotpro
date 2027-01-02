import { dayText } from "@/lib/dates";
import type { VoucherBatch } from "../shared/types";

export const BATCH_NAME_MAX = 60;
const clean = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, BATCH_NAME_MAX);

/** Another batch already has this name (vouchers are put into a batch by its name, so two may not share one). */
export const batchNameTaken = (batches: VoucherBatch[], name: string, except?: string) =>
  batches.some((b) => b.id !== except && (b.reference ?? "").toLowerCase() === clean(name).toLowerCase());

/** "Fri 02 Jan 2027, 14:41": the day and time it was made. */
export function datedBatchName(at = new Date()): string {
  const part = (o: Intl.DateTimeFormatOptions) => at.toLocaleString("en-GB", o);
  return `${part({ weekday: "short" })} ${dayText(at)}, ${part({ hour: "2-digit", minute: "2-digit" })}`;
}

/** The name as typed, with a number behind it when it is taken. Empty: the day and time. */
export function newBatchName(batches: VoucherBatch[], typed: string): string {
  const name = clean(typed) || datedBatchName();
  let free = name;
  for (let n = 2; batchNameTaken(batches, free); n += 1) free = `${name.slice(0, BATCH_NAME_MAX - 5)} ${clean(typed) ? n : `(${n})`}`;
  return free;
}
export { clean as cleanBatchName };
