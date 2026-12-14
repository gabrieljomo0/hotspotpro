"use client";

// Documentation: every topic on one page, all parts side by side, three across, each labelled with its topic. The chips at the top jump to a row; search narrows it all.

import { useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";

import { DOCUMENTATION } from "@/components/dashboard/documentation/documentationContent";

export default function DocumentationPage() {
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    if (!query.trim()) return DOCUMENTATION;
    const q = query.toLowerCase();
    return DOCUMENTATION.map((category) => ({
      ...category,
      sections: category.title.toLowerCase().includes(q)
        ? category.sections
        : category.sections.filter(
            (section) =>
              section.title.toLowerCase().includes(q) ||
              section.summary.toLowerCase().includes(q) ||
              section.points.some((p) => p.toLowerCase().includes(q)),
          ),
    })).filter((category) => category.sections.length > 0);
  }, [query]);

  function jump(id: string) {
    document.getElementById(`doc-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="w-full">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <BookOpen className="text-ink" size={30} />
            Documentation
          </h2>
          <p className="mt-1 text-sm text-muted">How each part of HotspotPro works. Every topic is below; click one to jump to it.</p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the documentation..."
            className="h-10 w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-sm outline-none focus:border-focus"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-muted">No documentation matches &quot;{query}&quot;.</div>
      ) : (
        <>
          <nav aria-label="Topics" className="mb-6 flex flex-wrap gap-2">
            {shown.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => jump(category.id)}
                className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 transition hover:border-primary hover:bg-soft"
              >
                {category.title}
              </button>
            ))}
          </nav>

          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.flatMap((category) =>
              category.sections.map((section, index) => (
                <article
                  key={`${category.id}-${section.id}`}
                  id={index === 0 ? `doc-${category.id}` : undefined}
                  data-testid={index === 0 ? `doc-row-${category.id}` : undefined}
                  className="scroll-mt-4 rounded-2xl border border-line bg-surface p-5 shadow-sm"
                >
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">{category.title}</p>
                  <h4 className="mb-1.5 text-base font-bold text-ink">{section.title}</h4>
                  <p className="text-sm leading-6 text-ink-2">{section.summary}</p>
                  {section.points.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {section.points.map((point, n) => (
                        <li key={n} className="flex gap-2 text-sm leading-6 text-muted">
                          <span className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-faint" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              )),
            )}
          </div>
        </>
      )}
    </section>
  );
}
