"use client";

// Documentation as pages: one topic per page, written like a document (headings, paragraphs, points), no cards.
// The topic row on top picks a page, Previous / Next turn pages, and search lists every matching part as one page.

import { useMemo, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Search } from "lucide-react";

import { DOCUMENTATION, type DocSection } from "@/components/dashboard/documentation/documentationContent";

function Part({ section, topic }: { section: DocSection; topic?: string }) {
  return (
    <section className="border-t border-line pt-6 first:border-t-0 first:pt-0">
      {topic && <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">{topic}</p>}
      <h3 className="mb-2 text-xl font-bold text-ink">{section.title}</h3>
      <p className="text-[15px] leading-7 text-ink-2">{section.summary}</p>
      {section.points.length > 0 && (
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] leading-7 text-ink-2 marker:text-faint">
          {section.points.map((point, index) => (
            <li key={index}>{point}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DocumentationPage() {
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const page = DOCUMENTATION[pageIndex];

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return DOCUMENTATION.flatMap((category) =>
      category.sections
        .filter(
          (s) =>
            category.title.toLowerCase().includes(q) ||
            s.title.toLowerCase().includes(q) ||
            s.summary.toLowerCase().includes(q) ||
            s.points.some((p) => p.toLowerCase().includes(q)),
        )
        .map((section) => ({ topic: category.title, section })),
    );
  }, [query]);

  function go(index: number) {
    setPageIndex(index);
    setQuery("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const searching = query.trim().length > 0;

  return (
    <section className="w-full">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <BookOpen className="text-ink" size={30} />
            Documentation
          </h2>
          <p className="mt-1 text-sm text-muted">How each part of HotspotPro works, one topic per page.</p>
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

      <nav aria-label="Pages" className="mb-5 flex flex-wrap gap-1.5">
        {DOCUMENTATION.map((category, index) => (
          <button
            key={category.id}
            type="button"
            onClick={() => go(index)}
            aria-current={!searching && index === pageIndex ? "page" : undefined}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              !searching && index === pageIndex ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"
            }`}
          >
            {category.title}
          </button>
        ))}
      </nav>

      <article data-testid="doc-page" className="rounded-2xl border border-line bg-surface px-6 py-8 shadow-sm md:px-12 md:py-10">
        {searching ? (
          <>
            <h2 className="mb-6 text-2xl font-bold text-ink md:text-3xl">
              {matches.length ? `${matches.length} result${matches.length === 1 ? "" : "s"} for "${query.trim()}"` : `Nothing matches "${query.trim()}"`}
            </h2>
            <div className="max-w-3xl space-y-6">
              {matches.map(({ topic, section }) => (
                <Part key={`${topic}-${section.id}`} section={section} topic={topic} />
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="mb-1 text-xs font-semibold text-muted">
              Page {pageIndex + 1} of {DOCUMENTATION.length}
            </p>
            <h2 className="mb-6 text-2xl font-bold text-ink md:text-3xl">{page.title}</h2>
            <div className="max-w-3xl space-y-6">
              {page.sections.map((section) => (
                <Part key={section.id} section={section} />
              ))}
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              {pageIndex > 0 ? (
                <button type="button" onClick={() => go(pageIndex - 1)} className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline">
                  <ChevronLeft size={16} /> {DOCUMENTATION[pageIndex - 1].title}
                </button>
              ) : (
                <span />
              )}
              {pageIndex < DOCUMENTATION.length - 1 && (
                <button type="button" onClick={() => go(pageIndex + 1)} className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline">
                  {DOCUMENTATION[pageIndex + 1].title} <ChevronRight size={16} />
                </button>
              )}
            </div>
          </>
        )}
      </article>
    </section>
  );
}
