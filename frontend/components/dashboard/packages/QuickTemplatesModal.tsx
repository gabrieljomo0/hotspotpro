"use client";

// Quick templates: ready-made packages grouped by how they end (time, time + data, data only,
// hours, free trial), plus templates saved from Create Package. "Use" opens Create Package
// filled in; nothing is created until the form is saved.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Clock, Database, Gift, Hourglass, Bookmark, Timer, Trash2, Users, X } from "lucide-react";

import { sym } from "@/components/dashboard/shared/currency";
import type { SavedPackageTemplate } from "../shared/types";
import { PACKAGE_TEMPLATES, SCENARIOS, fromSaved, type PackageTemplate, type TemplateScenario } from "./packageTemplates";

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

// One row of the card: a small label over a bold value, on a soft background.
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-soft/70 px-3 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="text-sm font-bold text-ink">{value}</p>
    </div>
  );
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
  const input = template.input;
  const limitBy = input.limitBy ?? "days";
  const unit = input.durationValue === 1 ? input.durationUnit.replace(/s$/, "") : input.durationUnit;
  const speed =
    input.downloadMbps > 0
      ? input.downloadMbps === input.uploadMbps
        ? `${input.downloadMbps} Mbps down & up`
        : `${input.downloadMbps} down / ${input.uploadMbps} up Mbps`
      : "No limit";
  return (
    <article data-testid="template-card" className="flex flex-col rounded-2xl border-2 border-line-soft bg-surface p-5">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tint text-ink-2">
            <Icon size={18} />
          </span>
          <div>
            <p className="font-bold text-ink">{template.name}</p>
            <p className="text-[11px] text-faint">Hotspot{input.pppoeEnabled ? " · PPPoE" : ""}</p>
          </div>
        </div>
        {template.badge && (
          <span className="shrink-0 rounded-full bg-[#fef3c7] px-2.5 py-1 text-[10px] font-bold text-[#92400e]">{template.badge}</span>
        )}
      </div>

      {template.description && <p className="mb-3 text-xs text-muted">{template.description}</p>}

      <div className="mb-4 space-y-2">
        <Detail label="Price" value={priceLabel(input)} />
        <Detail label="Lasts" value={limitBy === "data" ? "Until the data is used up" : `${input.durationValue} ${unit}`} />
        <Detail label="Data" value={limitBy === "days" || !input.fupValue ? "Unlimited" : `${input.fupValue} ${input.fupUnit}`} />
        <Detail label="Speed" value={speed} />
        <Detail label="Devices" value={input.devices > 1 ? `${input.devices} at once` : "1 device"} />
      </div>

      {ownerLabel && <p className="mb-2 text-[11px] text-muted">{ownerLabel}</p>}
      {onToggleAgents && template.saved && (
        <label className="mb-3 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink-2">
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
      <div className="mt-auto flex items-center gap-2">
        <button
          type="button"
          data-testid="use-template"
          onClick={onUse}
          className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          Use Template
        </button>
        {onDelete && (
          <button
            type="button"
            aria-label={`Remove template ${template.name}`}
            onClick={onDelete}
            className="rounded-xl border border-line p-2.5 text-muted hover:text-red-600"
          >
            <Trash2 size={15} />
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
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line-soft bg-surface px-6 py-5">
          <div>
            <h2 className="text-base font-bold text-ink">Package templates</h2>
            <p className="text-xs text-muted">Pick one, check the price and routers, then save. You can change anything.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-soft">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-6 px-6 py-6">
          {saved.length > 0 && (
            <section data-testid="saved-templates">
              <p className="mb-3 flex items-center gap-1.5 text-sm font-bold text-ink">
                <Bookmark size={14} />
                Saved templates
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {saved.map((s) => (
                  <TemplateCard
                    key={s.id}
                    template={fromSaved(s)}
                    onUse={() => onUseTemplate(fromSaved(s))}
                    ownerLabel={ownerName ? `Saved by ${ownerName(s.ownerAgentId)} · ${s.createdAt}` : s.createdAt}
                    onDelete={canManageSaved && onDeleteSaved ? () => confirmThen(`Delete the template "${s.name}"? Packages made from it stay.`, "Delete", () => onDeleteSaved(s.id)) : undefined}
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
                <p className="mb-3 text-xs text-muted">{scenario.note}</p>
                <div className="grid gap-4 sm:grid-cols-2">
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
