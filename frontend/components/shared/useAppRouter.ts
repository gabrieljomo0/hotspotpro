"use client";

// useRouter for the pages the business and its agents share (see portalView.tsx).

import { useMemo } from "react";
import { useRouter as useNextRouter } from "next/navigation";

import { useAppHref } from "./portalView";

export function useRouter() {
  const router = useNextRouter();
  const map = useAppHref();
  return useMemo(
    () => ({
      ...router,
      push: (href: string, options?: Parameters<typeof router.push>[1]) => { const to = map(href); if (to) router.push(to, options); },
      replace: (href: string, options?: Parameters<typeof router.replace>[1]) => { const to = map(href); if (to) router.replace(to, options); },
      back: () => router.back(),
      refresh: () => router.refresh(),
    }),
    [router, map],
  );
}
