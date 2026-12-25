"use client";

import { useState, useSyncExternalStore } from "react";

const noChanges = () => () => {};

/** One choice out of a few, remembered on this device. The first one is used until something is picked. */
export function useRememberedChoice<T extends string>(key: string, choices: readonly [T, ...T[]]): [T, (next: T) => void] {
  const saved = useSyncExternalStore(
    noChanges,
    () => {
      try { return choices.find((c) => c === window.localStorage.getItem(key)) ?? choices[0]; } catch { return choices[0]; }
    },
    () => choices[0],
  );
  const [picked, setPicked] = useState<T | null>(null);
  return [picked ?? saved, (next) => {
    setPicked(next);
    try { window.localStorage.setItem(key, next); } catch { /* private window: only for now */ }
  }];
}
