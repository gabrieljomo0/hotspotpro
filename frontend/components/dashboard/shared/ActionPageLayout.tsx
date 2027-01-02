"use client";

import { useRouter } from "@/components/shared/useAppRouter";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

function BackButton({
  backHref,
  backLabel,
}: {
  backHref: string;
  backLabel: string;
}) {
  const router = useRouter();

  function handleBack() {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push(backHref);
    }
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      className="mb-5 inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-surface print:hidden"
    >
      <ArrowLeft size={16} />
      {backLabel}
    </button>
  );
}

export function ActionPageLayout({
  eyebrow,
  title,
  subtitle,
  backHref = "/dashboards",
  backLabel = "Back",
  wide = false,
  bare = false,
  extraWide = false,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  wide?: boolean;
  /** Leave out the eyebrow/title/subtitle (the page draws its own header). */
  bare?: boolean;
  /** Wider page (max-w-6xl) for pages with long tab rows. */
  extraWide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`mx-auto w-full ${extraWide ? "max-w-6xl" : wide ? "max-w-5xl" : "max-w-2xl"}`}>
      {/* A plain "Back" is the top bar's arrow now; a named one ("Back to …") stays as a shortcut. */}
      {backLabel !== "Back" && <BackButton backHref={backHref} backLabel={backLabel} />}

      <section className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        {!bare && (
          <>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink">
              {eyebrow}
            </p>
            <h1 className="mt-2 text-2xl font-black text-ink">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
          </>
        )}

        <div className={bare ? "" : "mt-6"}>{children}</div>
      </section>
    </div>
  );
}

export function NotFoundCard({
  message = "This item may have been deleted or the link is out of date.",
  backHref = "/dashboards",
}: {
  message?: string;
  backHref?: string;
}) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <BackButton backHref={backHref} backLabel="Back" />

      <section className="rounded-2xl border border-line bg-surface p-8 text-center shadow-sm">
        <p className="text-lg font-bold text-ink">Not found</p>
        <p className="mt-2 text-sm text-muted">{message}</p>
      </section>
    </div>
  );
}
