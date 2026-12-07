import { Globe } from "lucide-react";

export function SitesVisitedSection({
  visits,
  totalDataMb,
}: {
  visits: Array<{ site: string; dataMb: number; minutes: number }>;
  totalDataMb: number;
}) {
  return (
    <div id="sites" className="mb-6 overflow-hidden rounded-xl border border-blue-200 scroll-mt-20">
      <div className="border-b border-blue-200 bg-blue-50 px-4 py-3">
        <p className="text-sm font-bold text-ink">
          Sites Visited This Session
        </p>
        <p className="text-xs text-muted">
          {visits.length} sites · {(totalDataMb / 1024).toFixed(2)} GB total
        </p>
      </div>
      <table className="w-full text-left text-sm">
        <thead className="bg-surface text-xs text-muted">
          <tr>
            <th className="px-4 py-2.5 font-semibold">Site</th>
            <th className="px-4 py-2.5 font-semibold">Data Used</th>
            <th className="px-4 py-2.5 font-semibold">Time Spent</th>
          </tr>
        </thead>
        <tbody>
          {visits.map((visit) => (
            <tr key={visit.site} className="border-t border-line-soft">
              <td className="px-4 py-2.5 font-semibold text-ink">
                <span className="inline-flex items-center gap-2">
                  <Globe size={14} className="text-faint" />
                  {visit.site}
                </span>
              </td>
              <td className="px-4 py-2.5 text-ink-2">{visit.dataMb} MB</td>
              <td className="px-4 py-2.5 text-ink-2">
                {visit.minutes} min
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
