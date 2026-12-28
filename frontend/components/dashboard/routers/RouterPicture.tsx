"use client";

// The router's picture on its profile. Every router gets one automatically from the model it reports:
// a real product photo for common MikroTik models (routerPhotos.ts), else a drawing of its kind of
// device (hAP, hEX, cAP/wAP, outdoor, rack, LTE…).
// The owner can replace it with a real photo; that photo is shrunk in the browser and saved on the router.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { useDevicePhoto } from "@/components/dashboard/routers/devicePhotos";
import { shrinkPicture } from "@/components/dashboard/routers/shrinkPicture";
import { routerModel } from "@/components/dashboard/routers/routerModel";
import { otherPhotoFor, routerPhotoFor } from "@/components/dashboard/routers/routerPhotos";

export type RouterFamily = "home-wifi" | "wired" | "ceiling-ap" | "outdoor" | "rack" | "lte" | "generic";

const FAMILY_LABEL: Record<RouterFamily, string> = {
  "home-wifi": "Wi-Fi router",
  wired: "Wired router",
  "ceiling-ap": "Access point",
  outdoor: "Outdoor unit",
  rack: "Rack router",
  lte: "LTE router",
  generic: "Router",
};

/** What kind of device a MikroTik board name is. */
export function routerFamily(model: string | null | undefined): RouterFamily {
  const m = (model ?? "").toLowerCase();
  if (!m || m === "unknown") return "generic";
  if (/chateau|lte|ltap|wap r|kne|atl|5g/.test(m)) return "lte";
  if (/^(ccr|crs|css|rb4011|rb5009|rb1100|rb3011|rb2011|l009|rb1200|cr\d)/.test(m) || /ccr|crs\d|rb5009|rb4011|rb1100/.test(m)) return "rack";
  if (/sxt|lhg|disc|mant|qrt|basebox|netbox|netmetal|groove|omnitik|wireless wire|cube|dynadish|nrray|metal|powerbox|ldf|sextant/.test(m)) return "outdoor";
  if (/^cap|^wap|\bcap\b|\bwap\b|audience/.test(m)) return "ceiling-ap";
  if (/hex|rb750|rb760|rb450|rb850|rb3011|powerbox|e50ug/.test(m)) return "wired";
  if (/hap|rb951|rb952|rb941|rb962|rb931|map|rb2011ui-2hnd|rb4011igs\+5/.test(m)) return "home-wifi";
  return "generic";
}

const INK = "#334155";
const BODY = "#f8fafc";
const EDGE = "#cbd5e1";
const LED = "#22c55e";
const PORT = "#475569";

function Ports({ x, y, n, w = 9, gap = 3 }: { x: number; y: number; n: number; w?: number; gap?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} x={x + i * (w + gap)} y={y} width={w} height={7} rx={1.2} fill={PORT} />
      ))}
    </>
  );
}

/** A clean drawing of the router's kind of device. */
export function RouterIllustration({ family, className }: { family: RouterFamily; className?: string }) {
  const common = { viewBox: "0 0 160 110", className, role: "img", "aria-label": FAMILY_LABEL[family] } as const;
  switch (family) {
    case "home-wifi":
      return (
        <svg {...common}>
          <ellipse cx="80" cy="96" rx="58" ry="5" fill="#e2e8f0" />
          <rect x="28" y="38" width="104" height="52" rx="12" fill={BODY} stroke={EDGE} strokeWidth="2" />
          <path d="M40 46 Q80 30 120 46" fill="none" stroke={EDGE} strokeWidth="1.5" />
          <circle cx="44" cy="76" r="2.5" fill={LED} />
          <circle cx="54" cy="76" r="2.5" fill={LED} />
          <circle cx="64" cy="76" r="2.5" fill="#94a3b8" />
          <path d="M98 66 a10 10 0 0 1 16 0 M102 70 a5 5 0 0 1 8 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
          <circle cx="106" cy="74" r="1.8" fill={INK} />
        </svg>
      );
    case "wired":
      return (
        <svg {...common}>
          <ellipse cx="80" cy="92" rx="60" ry="5" fill="#e2e8f0" />
          <rect x="22" y="44" width="116" height="42" rx="6" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
          <rect x="22" y="44" width="116" height="10" rx="5" fill="#334155" />
          <Ports x={34} y={66} n={5} w={12} gap={4} />
          <circle cx="124" cy="70" r="2.5" fill={LED} />
          <circle cx="124" cy="78" r="2.5" fill="#64748b" />
        </svg>
      );
    case "ceiling-ap":
      return (
        <svg {...common}>
          <ellipse cx="80" cy="96" rx="44" ry="5" fill="#e2e8f0" />
          <circle cx="80" cy="56" r="38" fill={BODY} stroke={EDGE} strokeWidth="2" />
          <circle cx="80" cy="56" r="26" fill="none" stroke={EDGE} strokeWidth="1.5" />
          <circle cx="80" cy="56" r="4" fill={LED} />
          <path d="M66 40 a20 20 0 0 1 28 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "outdoor":
      return (
        <svg {...common}>
          <rect x="74" y="20" width="6" height="84" rx="2" fill="#94a3b8" />
          <rect x="44" y="26" width="58" height="62" rx="10" fill={BODY} stroke={EDGE} strokeWidth="2" transform="rotate(-8 73 57)" />
          <circle cx="72" cy="56" r="16" fill="none" stroke={EDGE} strokeWidth="1.5" />
          <circle cx="72" cy="56" r="3" fill={LED} />
          <path d="M108 40 a18 18 0 0 1 0 30 M116 34 a28 28 0 0 1 0 42" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "rack":
      return (
        <svg {...common}>
          <ellipse cx="80" cy="86" rx="70" ry="5" fill="#e2e8f0" />
          <rect x="10" y="46" width="140" height="34" rx="4" fill="#1e293b" stroke="#0f172a" strokeWidth="2" />
          <rect x="14" y="52" width="6" height="22" rx="1" fill="#475569" />
          <rect x="140" y="52" width="6" height="22" rx="1" fill="#475569" />
          <Ports x={28} y={55} n={8} w={9} gap={3} />
          <Ports x={28} y={66} n={8} w={9} gap={3} />
          <rect x={126 - 14} y={56} width="10" height="16" rx="1.5" fill="#0ea5e9" />
          <circle cx="132" cy="60" r="2" fill={LED} />
        </svg>
      );
    case "lte":
      return (
        <svg {...common}>
          <ellipse cx="80" cy="96" rx="52" ry="5" fill="#e2e8f0" />
          <rect x="40" y="24" width="5" height="34" rx="2.5" fill={INK} transform="rotate(-12 42 58)" />
          <rect x="115" y="24" width="5" height="34" rx="2.5" fill={INK} transform="rotate(12 118 58)" />
          <rect x="34" y="50" width="92" height="42" rx="10" fill={BODY} stroke={EDGE} strokeWidth="2" />
          <text x="80" y="76" textAnchor="middle" fontSize="13" fontWeight="700" fill={INK} fontFamily="system-ui, sans-serif">LTE</text>
          <circle cx="48" cy="82" r="2.5" fill={LED} />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <ellipse cx="80" cy="94" rx="58" ry="5" fill="#e2e8f0" />
          <rect x="30" y="46" width="100" height="42" rx="8" fill={BODY} stroke={EDGE} strokeWidth="2" />
          <Ports x={44} y={68} n={4} w={11} gap={4} />
          <circle cx="116" cy="72" r="2.5" fill={LED} />
        </svg>
      );
  }
}

type PictureRouter = { ip: string; hardwareModel?: string | null; photoDataUrl?: string | null; name?: string };

/** The router's own photo if the owner added one, otherwise the drawing for its model. */
export function RouterPicture({ router, className = "h-full w-full" }: { router: PictureRouter; className?: string }) {
  if (router.photoDataUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={router.photoDataUrl} alt={router.name ? `${router.name} photo` : "Router photo"} className={`${className} object-contain`} />;
  }
  const photo = routerPhotoFor(router.hardwareModel);
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt={`${router.hardwareModel} photo`} data-testid="router-photo" className={`${className} object-contain`} loading="lazy" />;
  }
  return <RouterIllustration family={routerFamily(router.hardwareModel)} className={className} />;
}

/** The picture box on the router's profile, with Change photo / Use the standard picture. */
export function RouterPictureCard({ router }: { router: PictureRouter }) {
  const { updateRouterDetails, showToast } = useDashboard();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const model = routerModel(router);
  const family = routerFamily(router.hardwareModel);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return showToast("Choose a picture (JPG, PNG or WebP).");
    if (file.size > 15 * 1024 * 1024) return showToast("That picture is too large. Choose one under 15 MB.");
    setBusy(true);
    try {
      const photoDataUrl = await shrinkPicture(file);
      updateRouterDetails(router.ip, { photoDataUrl });
      showToast("Router photo saved.");
    } catch {
      showToast("Could not read that picture. Try another one.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div data-testid="router-picture-card" className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
      <div className="flex h-32 w-44 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-gradient-to-b from-white to-[#f4f4f4] p-2">
        <RouterPicture router={router} />
      </div>
      <div className="min-w-0 text-center sm:text-left">
        <p className="text-sm font-bold text-ink">{model ? `MikroTik ${model}` : "MikroTik router"}</p>
        <p className="text-xs text-muted">
          {router.photoDataUrl
            ? "Your own photo of this router."
            : model
              ? `${FAMILY_LABEL[family]}: picture chosen from the model the router reported.`
              : "The picture updates by itself once the router reports its model."}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2 sm:justify-start">
          <input ref={input} type="file" accept="image/*" className="hidden" data-testid="router-photo-input" onChange={(e) => void pick(e.target.files?.[0])} />
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
          >
            <Camera size={13} />
            {busy ? "Saving…" : router.photoDataUrl ? "Change photo" : "Add your own photo"}
          </button>
          {router.photoDataUrl && (
            <button
              type="button"
              onClick={() => confirmThen("Remove your photo? The standard picture is shown again.", "Remove", () => {
                updateRouterDetails(router.ip, { photoDataUrl: null });
                showToast("Back to the standard picture.");
              })}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-muted hover:bg-soft"
            >
              <Trash2 size={13} />
              Use the standard picture
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

type Kind = "ap" | "link" | "switch" | "router" | "other";
const DRAWN: Record<Kind, RouterFamily> = { ap: "ceiling-ap", link: "outdoor", switch: "wired", router: "generic", other: "generic" };
const photoOf = (model?: string | null) => routerPhotoFor(model) ?? otherPhotoFor(model);

/** Any device on the network: the owner's own photo of it (by MAC), a photo of its model, or a drawing of the kind of device it is. */
export function DeviceImage({ model, name, mac, kind = "ap", className = "" }: { mac?: string | null; model?: string | null; /** Often the model too, when it reports no other. */ name?: string | null; kind?: Kind; className?: string }) {
  const own = useDevicePhoto(mac);
  const photo = photoOf(model) ?? otherPhotoFor(name);
  const known = routerFamily(model);
  return (
    <span data-testid="device-picture" title={model || undefined} className={`flex items-center justify-center overflow-hidden rounded-lg border border-line-soft bg-white p-1 ${className}`}>
      {own || photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={own ?? photo!} alt={own ? "Your photo of it" : `${model || name} photo`} data-testid={own ? "own-photo" : "router-photo"} className="h-full w-full object-contain" loading="lazy" />
      ) : (
        <RouterIllustration family={known === "generic" ? DRAWN[kind] : known} className="h-full w-full" />
      )}
    </span>
  );
}

/** The small picture in lists. */
export const DevicePicture = ({ className = "", ...rest }: { mac?: string | null; model?: string | null; kind?: "ap" | "router"; className?: string }) => <DeviceImage {...rest} className={`h-10 w-12 shrink-0 ${className}`} />;
