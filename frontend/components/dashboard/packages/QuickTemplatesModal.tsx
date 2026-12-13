"use client";

// Quick templates: ready-made packages grouped by how they end (time, time + data, data only,
// hours, free trial), plus templates saved from Create Package. "Use" opens Create Package
// filled in; nothing is created until the form is saved.

import { Clock, Database, Gift, Hourglass, Bookmark, Timer, Trash2, Users, X } from "lucide-react";

import { sym } from "@/components/dashboard/shared/currency";
import type { SavedPackageTemplate } from "../shared/types";
import { PACKAGE_TEMPLATES, SCENARIOS, fromSaved, templateSummary, type PackageTemplate, type TemplateScenario } from "./packageTemplates";

const ICONS: Record<TemplateScenario, typeof Clock> = {
  time: Clock,
  "time-data": Timer,
  data: Database,
  hours: Hourglass,
  trial: Gift,
  saved: Bookmark,
};

function priceLabel(input: PackageTemplate["input"]) {
  const n = Number(String(input.price).replace(/[^0-9.]/g, "")) || 0;
  return input.freeTrial || n === 0 ? "Free" : `${sym()} ${input.price}`;
}

function TemplateCard({
  template,
  onUse,
  onDelete,
  onToggleAgents,
  ownerLabel,
}: {
  template: PackageTemplate;
  onUse: () => void;
  onDelete?: () => void;
  onToggleAgents?: (on: boolean) => void;
  ownerLabel?: string;
}) {
  const Icon = ICONS[template.scenario];
  return (
    <article data-testid="template-card" className="flex flex-col rounded-xl border border-line bg-surface p-3">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-tint text-ink-2">
          <Icon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink">{template.name}</p>
          <p className="text-lg font-black leading-tight text-ink">{priceLabel(template.input)}</p>
        </div>
        {template.badge && (
          <span className="shrink-0 rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-bold text-[#92400e]">{template.badge}</span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {templateSummary(template.input).map((part) => (
          <span key={part} className="rounded-full bg-soft px-2 py-0.5 text-[11px] font-semibold text-ink-2">
            {part}
          </span>
        ))}
      </div>
      {ownerLabel && <p className="mt-1.5 text-[11px] text-muted">{ownerLabel}</p>}
      {onToggleAgents && template.saved && (
        <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-2">
          <input
            type="checkbox"
            data-testid="template-for-agents"
            checked={template.saved.forAgents}
            onChange={(event) => onToggleAgents(event.target.checked)}
            className="h-3.5 w-3.5 accent-[#16a34a]"
          />
          <Users size={12} />
          Agents can use it
        </label>
      )}
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          data-testid="use-template"
          onClick={onUse}
          className="flex-1 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          Use
        </button>
        {onDelete && (
          <button
            type="button"
            aria-label={`Remove template ${template.name}`}
            onClick={onDelete}
            className="rounded-lg border border-line p-2 text-muted hover:text-red-600"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </article>
  );
}

export function QuickTemplatesModal({
  open,
  onClose,
  onUseTemplate,
  saved = [],
  canManageSaved = false,
  onDeleteSaved,
  onToggleSavedForAgents,
  ownerName,
}: {
  open: boolean;
  onClose: () => void;
  onUseTemplate: (template: PackageTemplate) => void;
  /** Saved templates this person may use (already filtered for agents). */
  saved?: SavedPackageTemplate[];
  /** Admin: remove templates and choose which ones agents see. */
  canManageSaved?: boolean;
  onDeleteSaved?: (id: string) => void;
  onToggleSavedForAgents?: (id: string, on: boolean) => void;
  /** Label for who saved a template ("Admin", an agent's name). */
  ownerName?: (ownerAgentId: string) => string;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/50 p-4">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />

      <div data-testid="templates-modal" className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-surface shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line-soft bg-surface px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-ink">Package templates</h2>
            <p className="text-xs text-muted">Pick one, check the price and routers, then save. You can change anything.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5 px-5 py-5">
          {saved.length > 0 && (
            <section data-testid="saved-templates">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink">
                <Bookmark size={14} />
                Saved templates
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {saved.map((s) => (
                  <TemplateCard
                    key={s.id}
                    template={fromSaved(s)}
                    onUse={() => onUseTemplate(fromSaved(s))}
                    ownerLabel={ownerName ? `Saved by ${ownerName(s.ownerAgentId)} · ${s.createdAt}` : s.createdAt}
                    onDelete={canManageSaved && onDeleteSaved ? () => onDeleteSaved(s.id) : undefined}
                    onToggleAgents={canManageSaved && onToggleSavedForAgents ? (on) => onToggleSavedForAgents(s.id, on) : undefined}
                  />
                ))}
              </div>
            </section>
          )}

          {SCENARIOS.map((scenario) => {
            const items = PACKAGE_TEMPLATES.filter((t) => t.scenario === scenario.key);
            if (items.length === 0) return null;
            const Icon = ICONS[scenario.key];
            return (
              <section key={scenario.key} data-testid={`scenario-${scenario.key}`}>
                <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <Icon size={14} />
                  {scenario.title}
                </p>
                <p className="mb-2 text-xs text-muted">{scenario.note}</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((template) => (
                    <TemplateCard key={template.key} template={template} onUse={() => onUseTemplate(template)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
