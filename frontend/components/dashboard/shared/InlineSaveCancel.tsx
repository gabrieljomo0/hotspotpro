"use client";

/** Save / Cancel shown next to a switch that was flipped but not saved yet. */
export function InlineSaveCancel({ onSave, onCancel, testId }: { onSave: () => void; onCancel: () => void; testId: string }) {
  return (
    <span data-testid={testId} className="inline-flex items-center gap-2">
      <button type="button" onClick={onSave} data-testid={`${testId}-save`} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover">
        Save
      </button>
      <button type="button" onClick={onCancel} data-testid={`${testId}-cancel`} className="rounded-lg border border-focus bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft">
        Cancel
      </button>
    </span>
  );
}
