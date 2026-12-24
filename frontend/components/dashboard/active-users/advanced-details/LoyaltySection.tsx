import { Star } from "lucide-react";

import type { LoyaltyStanding } from "../../shared/loyalty";

export function LoyaltySection({
  standing: { enabled, haveText, goalText, reward, canRedeem },
  onRedeem,
}: {
  standing: LoyaltyStanding;
  onRedeem: () => void;
}) {
  return (
    <div id="loyalty" className="rounded-xl border border-amber-200 bg-surface p-4 scroll-mt-20">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <Star size={18} />
          </div>
          <div>
            <p className="text-sm font-bold text-ink">
              {haveText} so far
            </p>
            <p className="text-xs text-ink">
              {enabled
                ? `${goalText} = a free ${reward} voucher`
                : "Loyalty programme is currently disabled in Settings."}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!canRedeem}
          onClick={onRedeem}
          className="shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-tint disabled:text-white/70"
        >
          Redeem
        </button>
      </div>
    </div>
  );
}
