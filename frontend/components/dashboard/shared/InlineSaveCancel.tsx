"use client";

/** Save / Cancel shown next to a switch that was flipped but not saved yet. */
export function InlineSaveCancel({ onSave, onCancel, testId }: { onSave: () => void; onCancel: () => void; testId: string }) {
  return (
    <span data-testid={testId} className="inline-flex items-center gap-2">
      <button type="button" onClick={onSave} data-testid={`${testId}-save`} className="rounded-lg bg-[#1a1a1a] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#111111]">
        Save
      </button>
      <button type="button" onClick={onCancel} data-testid={`${testId}-cancel`} className="rounded-lg border border-[#1a1a1a] bg-white px-3 py-1.5 text-xs font-bold text-[#1a1a1a] hover:bg-[#f4f4f4]">
        Cancel
      </button>
    </span>
  );
}
