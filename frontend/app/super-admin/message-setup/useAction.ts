"use client";

import { useState } from "react";

import { CONNECTIONS } from "../connections";
import { api } from "../ui";

/** Runs one action and keeps its answer next to the card it belongs to. */
export function useAction(reload: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function run<T>(body: Record<string, unknown>, done: string | ((r: T) => string)) {
    setBusy(true);
    setNote("");
    let ok = true;
    try {
      const r = await api<T>(CONNECTIONS, { method: "POST", body: JSON.stringify(body) });
      setNote(typeof done === "string" ? done : done(r));
      await reload();
    } catch (e) {
      ok = false;
      setNote((e as Error).message);
    }
    setBusy(false);
    return ok;
  }
  return { busy, note, run };
}
