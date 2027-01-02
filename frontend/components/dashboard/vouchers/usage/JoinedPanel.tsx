"use client";

// Vouchers that were put together on one phone: the one it started with and every one added to it, what each gave and
// what of it was used, whether each counts in the revenue, and the phone that used them.

import Link from "@/components/shared/AppLink";
import { dataText } from "@/lib/dataSize";
import { dateTimeText } from "@/lib/dates";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { CountedCell, type Counted } from "./Counted";
import { duration } from "./time";

type Share = { given: number; used: number | null; lost: number | null; left: number };
type Member = Counted & { packageName: string; at: number | null; seconds: number | null; bytes: number | null; time: Share | null; data: Share | null };
export type Joined = { holder: string; vouchers: Member[]; seconds: number | null; bytes: number | null; endsAt: number | null; status: string };

const usedText = (s: Share | null, text: (n: number) => string) => (!s ? "" : s.used === null ? "Not recorded" : `${text(s.used)} used`);
const leftText = (s: Share | null, text: (n: number) => string) => (!s ? "" : s.left > 0 ? `, ${text(s.left)} left` : ", none left");

export function JoinedPanel({ joined, code, phones, onChanged }: { joined: Joined; code: string; phones: string[]; onChanged: () => void }) {
  const time = joined.seconds !== null, data = joined.bytes !== null;
  const added = joined.holder.toLowerCase() !== code.toLowerCase();
  const cell = "py-3 pr-4 align-top";
  const n = joined.vouchers.length;
  const phone = phones.length ? phones.join(" and ") : null;
  return (
    <article className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="joined-vouchers">
      <div className="border-b border-line px-5 py-4">
        <h3 className="text-lg font-bold text-ink">{n} vouchers joined into one</h3>
        <p className="mt-0.5 text-sm text-ink-2" data-testid="joined-text">
          {added ? <>This voucher was added to <Link href={voucherUsageHref(joined.holder)} className="font-mono font-bold text-ink hover:underline">{joined.holder}</Link>.</> : <>Another voucher was added to this one{n > 2 ? `, ${n - 1} times` : ""}.</>}{" "}
          {phone ? <><strong className="text-ink">{phone}</strong> used {n === 2 ? "both" : `all ${n}`}.</> : "The phone's name is not known."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>{["Voucher", ...(time ? ["Time"] : []), ...(data ? ["Data"] : []), "In the revenue"].map((h, i) => <th key={h} className={`py-2.5 pr-4 font-semibold ${i ? "" : "pl-5"}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line-soft text-ink-2">
            {joined.vouchers.map((v, i) => {
              const here = v.code.toLowerCase() === code.toLowerCase();
              return (
                <tr key={v.code} data-testid="joined-row">
                  <td className={`${cell} pl-5`}>
                    {here ? <span className="font-mono font-bold text-ink">{v.code}</span> : <Link href={voucherUsageHref(v.code)} className="font-mono font-bold text-ink hover:underline">{v.code}</Link>}
                    {here && <span className="ml-2 text-xs font-semibold text-muted">this one</span>}
                    <span className="block text-xs text-muted">{v.packageName}</span>
                    {v.at && <span className="block text-xs text-muted">{i ? "Added" : "Started"} {dateTimeText(v.at)}</span>}
                  </td>
                  {time && <td className={cell}><b className="text-ink">{i ? "+ " : ""}{v.seconds === null ? "None" : duration(v.seconds)}</b><span className="block text-xs text-muted">{usedText(v.time, duration)}{leftText(v.time, duration)}</span></td>}
                  {data && <td className={cell}><b className="text-ink">{i ? "+ " : ""}{v.bytes === null ? "None" : dataText(v.bytes)}</b><span className="block text-xs text-muted">{usedText(v.data, dataText)}{leftText(v.data, dataText)}</span></td>}
                  <td className={cell}><CountedCell sale={v} onChanged={onChanged} /></td>
                </tr>
              );
            })}
            <tr className="bg-soft-2 font-bold text-ink" data-testid="joined-total">
              <td className="py-3 pl-5 pr-4">Together</td>
              {time && <td className="py-3 pr-4">{duration(joined.seconds!)}</td>}
              {data && <td className="py-3 pr-4">{dataText(joined.bytes!)}</td>}
              <td className="py-3 pr-4 text-xs font-normal text-muted">{joined.endsAt ? `Until ${dateTimeText(joined.endsAt)}` : ""}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}
