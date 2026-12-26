"use client";

// The owner's own photos of access points, by MAC (/api/routers/device-photo). One shared list for every picture on the page.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Trash2 } from "lucide-react";
import { shrinkPicture } from "@/components/dashboard/routers/shrinkPicture";

const URL_ = "/api/routers/device-photo";
let photos: Record<string, string> = {};
let loadedAt = 0;
const listeners = new Set<() => void>();
const key = (mac: string) => mac.trim().toUpperCase().replace(/-/g, ":");

async function load(force = false) {
  if (!force && Date.now() - loadedAt < 30_000) return;
  loadedAt = Date.now();
  try {
    const response = await fetch(URL_, { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) return;
    photos = ((await response.json()) as { photos?: Record<string, string> }).photos ?? {};
    listeners.forEach((tell) => tell());
  } catch {
    /* the standard pictures stay */
  }
}

/** Address of the owner's photo of this device, or null. */
export function useDevicePhoto(mac?: string | null): string | null {
  const all = useSyncExternalStore((tell) => { listeners.add(tell); return () => listeners.delete(tell); }, () => photos, () => photos);
  useEffect(() => { if (mac) void load(); }, [mac]);
  const v = mac ? all[key(mac)] : undefined;
  return v ? `${URL_}?mac=${encodeURIComponent(key(mac!))}&v=${v}` : null;
}

/** Add, change or remove the photo of one device. */
export function DevicePhotoButtons({ mac }: { mac: string }) {
  const photo = useDevicePhoto(mac);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(file: File | null) {
    setError("");
    if (file && !file.type.startsWith("image/")) return setError("Choose a picture (JPG, PNG or WebP).");
    if (file && file.size > 15 * 1024 * 1024) return setError("That picture is too large. Choose one under 15 MB.");
    setBusy(true);
    try {
      let image: string | null = null;
      if (file) {
        image = await shrinkPicture(file, 320, 0.75).catch(() => { throw new Error("Could not read that picture. Try another one."); });
      }
      const response = await fetch(URL_, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mac: key(mac), image }) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { message?: string }).message || "The photo was not saved.");
      await load(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const button = "inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input ref={input} type="file" accept="image/*" className="hidden" aria-label="Photo" data-testid="device-photo-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void save(f); }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={button} data-testid="device-photo-add"><Camera size={13} />{busy ? "Saving…" : photo ? "Change photo" : "Add your own photo"}</button>
      {photo && <button type="button" disabled={busy} onClick={() => confirmThen("Remove this photo? The standard picture is shown again.", "Remove", () => void save(null))} className={button} data-testid="device-photo-remove"><Trash2 size={13} />Remove photo</button>}
      {error && <span role="alert" className="text-xs font-semibold text-red-600">{error}</span>}
    </div>
  );
}
