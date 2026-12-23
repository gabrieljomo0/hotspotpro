"use client";

// Back and Forward, in the top bar of every page (owner dashboard, agent portal, super admin).
// The installed app has no browser bar, so these are the way back from any page.

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";

type Nav = { canGoBack?: boolean; canGoForward?: boolean };

export function NavArrows({ home }: { home: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState({ back: true, forward: true });

  useEffect(() => {
    // Chrome / Edge / installed app know whether there is a page to go to; elsewhere both stay on.
    const nav = (window as unknown as { navigation?: Nav }).navigation;
    const update = () => {
      if (nav && typeof nav.canGoBack === "boolean") setState({ back: nav.canGoBack || pathname !== home, forward: !!nav.canGoForward });
    };
    const id = window.setTimeout(update, 0);
    return () => window.clearTimeout(id);
  }, [pathname, home]);

  function back() {
    const nav = (window as unknown as { navigation?: Nav }).navigation;
    const can = nav && typeof nav.canGoBack === "boolean" ? nav.canGoBack : window.history.length > 1;
    if (can) router.back();
    else router.push(home);
  }

  const btn = "rounded-xl p-1.5 text-ink-2 sm:p-2 transition hover:bg-soft disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex shrink-0 sm:mr-2 items-center" data-testid="nav-arrows">
      <button type="button" onClick={back} disabled={!state.back} className={btn} aria-label="Back" title="Back" data-testid="nav-back">
        <ArrowLeft size={20} />
      </button>
      <button type="button" onClick={() => router.forward()} disabled={!state.forward} className={btn} aria-label="Forward" title="Forward" data-testid="nav-forward">
        <ArrowRight size={20} />
      </button>
    </div>
  );
}
