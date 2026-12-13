// Shared look for the package form sections.
// Green = must fill. Plain = optional.
export const MUST_CARD = "border-2 border-[#16a34a] bg-[rgba(22,163,74,0.07)]";
export function SectionBadge({ must }: { must: boolean }) {
  return must ? (
    <span className="ml-auto whitespace-nowrap rounded-full bg-[#16a34a] px-2.5 py-0.5 text-[11px] font-bold text-white">Fill this</span>
  ) : (
    <span className="ml-auto whitespace-nowrap rounded-full bg-soft px-2.5 py-0.5 text-[11px] font-bold text-muted">Optional</span>
  );
}
export function StepDot({ step, must }: { step: number; must: boolean }) {
  return (
    <span
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
        must ? "bg-[#16a34a] text-white" : "bg-soft text-ink-2"
      }`}
    >
      {step}
    </span>
  );
}

