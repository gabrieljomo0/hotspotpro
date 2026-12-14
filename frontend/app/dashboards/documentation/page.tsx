"use client";

import { useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";

import { DOCUMENTATION } from "@/components/dashboard/documentation/documentationContent";

export default function DocumentationPage() {
  const [query, setQuery] = useState("");
  const [activeCategoryId, setActiveCategoryId] = useState(DOCUMENTATION[0].id);

  const filteredCategories = useMemo(() => {
    if (!query.trim()) return DOCUMENTATION;
    const q = query.toLowerCase();
    return DOCUMENTATION.map((category) => ({
      ...category,
      sections: category.sections.filter(
        (section) =>
          section.title.toLowerCase().includes(q) ||
          section.summary.toLowerCase().includes(q) ||
          section.points.some((p) => p.toLowerCase().includes(q)) ||
          category.title.toLowerCase().includes(q),
      ),
    })).filter((category) => category.sections.length > 0);
  }, [query]);

  const activeCategory =
    filteredCategories.find((c) => c.id === activeCategoryId) ?? filteredCategories[0];

  return (
    <section className="w-full">
      <div className="mb-6">
        <h2 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
          <BookOpen className="text-ink" size={30} />
          Documentation
        </h2>
        <p className="max-w-2xl text-sm text-muted md:text-base">
          How each part of HotspotPro works. Pick a topic or search.
        </p>
      </div>

      <div className="relative mb-5">
        <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search the documentation..."
          className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-4 text-sm outline-none focus:border-focus"
        />
      </div>

      {filteredCategories.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-faint">
          No documentation matches &quot;{query}&quot;.
        </div>
      ) : (
        <div>
          <nav aria-label="Topics" className="mb-5 flex flex-wrap gap-2">
            {filteredCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveCategoryId(category.id)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                  activeCategory?.id === category.id ? "border-primary bg-soft text-ink" : "border-line bg-surface text-ink-2 hover:bg-soft"
                }`}
              >
                {category.title}
              </button>
            ))}
          </nav>

          {activeCategory && (
            <div className="grid gap-4 lg:grid-cols-2">
              <h3 className="text-2xl font-bold text-ink lg:col-span-2">{activeCategory.title}</h3>
              {activeCategory.sections.map((section) => (
                <article
                  key={section.id}
                  className="rounded-2xl border border-line bg-surface p-6 shadow-sm"
                >
                  <h4 className="mb-2 text-base font-bold text-ink">{section.title}</h4>
                  <p className="mb-3 text-sm leading-6 text-ink-2">{section.summary}</p>
                  {section.points.length > 0 && (
                    <ul className="space-y-1.5">
                      {section.points.map((point, index) => (
                        <li key={index} className="flex gap-2 text-sm leading-6 text-muted">
                          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-faint" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
