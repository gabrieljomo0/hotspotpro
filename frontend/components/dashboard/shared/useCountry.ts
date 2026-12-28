"use client";

import { useEffect, useState } from "react";

/** The business's country (Settings → General → Country & region). null while it loads; Ghana when none was chosen. */
export function useCountry(): string | null {
  const [country, setCountry] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/state/region", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc: { value?: { country?: string } } | null) => live && setCountry(doc?.value?.country || "Ghana"))
      .catch(() => live && setCountry("Ghana"));
    return () => { live = false; };
  }, []);
  return country;
}
