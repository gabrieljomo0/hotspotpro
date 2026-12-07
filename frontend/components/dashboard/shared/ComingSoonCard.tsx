import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function ComingSoonCard({
  title,
  description,
  backHref,
  backLabel = "Back",
}: {
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div>
      {backHref && (
        <Link
          href={backHref}
          className="mb-5 inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-surface"
        >
          <ArrowLeft size={16} />
          {backLabel}
        </Link>
      )}

      <div className="rounded-2xl border border-line bg-surface p-10 text-center shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <p className="text-lg font-bold text-ink">{title}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          {description}
        </p>
      </div>
    </div>
  );
}
