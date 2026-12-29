import { Star } from "lucide-react";

/** Five stars, filled up to the rating (to the nearest half). */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const part = Math.max(0, Math.min(1, Math.round((value - n + 1) * 2) / 2));
        return (
          <span key={n} className="relative inline-block shrink-0" style={{ width: size, height: size }}>
            <Star size={size} className="absolute inset-0 text-line-strong" />
            {part > 0 && <span className="absolute inset-0 overflow-hidden" style={{ width: size * part }}><Star size={size} className="max-w-none fill-amber-400 text-amber-500" /></span>}
          </span>
        );
      })}
    </span>
  );
}
