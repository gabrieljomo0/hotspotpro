"use client";

import { useSyncExternalStore } from "react";

/** The address this site is really served from (webhooks and links point here). */
export function useBusinessAddress() {
  return useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
}
