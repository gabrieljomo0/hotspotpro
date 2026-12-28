"use client";

// The four forms the map can be drawn in. The choice is kept on this device and counts for every map.

import { useSyncExternalStore } from "react";
import { Cable, CircleDot, Images, ListTree } from "lucide-react";

export type MapForm = "pictures" | "ports" | "tree" | "circle";
const FORMS = [["pictures", "Pictures", Images], ["ports", "Ports", Cable], ["tree", "Tree", ListTree], ["circle", "Circle", CircleDot]] as const;
const KEY = "hsp-map-form", CHANGED = "hsp-map-form-changed";

/** Until someone chooses: pictures on a phone, ports on a bigger screen. */
const usual = (): MapForm => (window.matchMedia("(max-width: 639px)").matches ? "pictures" : "ports");
const read = (): MapForm => {
  try { return FORMS.find(([f]) => f === localStorage.getItem(KEY))?.[0] ?? usual(); } catch { return usual(); }
};
const listen = (tell: () => void) => {
  window.addEventListener(CHANGED, tell);
  window.addEventListener("storage", tell);
  return () => { window.removeEventListener(CHANGED, tell); window.removeEventListener("storage", tell); };
};
export const useMapForm = (): MapForm => useSyncExternalStore(listen, read, () => "ports");

export function FormPicker({ className = "" }: { className?: string }) {
  const form = useMapForm();
  return (
    <div className={`flex h-10 rounded-lg border border-line bg-surface p-1 text-sm font-semibold ${className}`} role="group" aria-label="How the map is drawn" data-testid="map-forms">
      {FORMS.map(([f, label, Icon]) => (
        <button key={f} type="button" data-testid={`map-form-${f}`} aria-pressed={form === f} onClick={() => { try { localStorage.setItem(KEY, f); } catch { /* not kept */ } window.dispatchEvent(new Event(CHANGED)); }} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 sm:px-3 ${form === f ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"}`}>
          <Icon size={15} className="hidden sm:block" />{label}
        </button>
      ))}
    </div>
  );
}
