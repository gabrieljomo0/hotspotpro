// Real product photos for common MikroTik models (from MikroTik's own product pages), kept in
// public/routers/. A router or access point gets one automatically from the model it reports;
// anything not listed falls back to the drawing for its kind of device.

/** [pattern on the model with spaces, dashes and ^ removed, photo file]. Most specific first. */
const PHOTOS: [RegExp, string][] = [
  [/hapaxs|e62iugs/, "hap-ax-s"],
  [/hapaxlite|l41g2axd/, "hap-ax-lite"],
  [/hapax3|c53uig/, "hap-ax3"],
  [/hapax2|c52ig/, "hap-ax2"],
  [/hapac3|rbd53ig/, "hap-ac3"],
  [/hapac2|rbd52g/, "hap-ac2"],
  [/hapaclite|rb952ui/, "hap-ac-lite"],
  [/hapac|rb962uigs/, "hap-ac"],
  [/haplite|rb9412nd/, "hap-lite"],
  [/rb951ui2hnd|rb951g2hnd/, "rb951ui-2hnd"],
  [/^hap$|rb951ui2nd/, "hap"],
  [/hexs|rb760igs/, "hex-s"],
  [/hexlite|rb750r2/, "hex-lite"],
  [/^hex|rb750gr3|e50ug/, "hex"],
  [/l009/, "l009"],
  [/rb4011/, "rb4011"],
  [/rb5009/, "rb5009"],
  [/rb3011/, "rb3011"],
  [/rb2011/, "rb2011"],
  [/ccr2004/, "ccr2004"],
  [/capax|capgi5haxd/, "cap-ax"],
  [/capac|rbcapgi5acd/, "cap-ac"],
  [/wapax|wapg5haxd/, "wap-ax"],
  [/wapac|rbwapg5hacd/, "wap-ac"],
  [/^wap$|rbwap2nd/, "wap"],
  [/chateau.*lte12|d53g5hacd2hntc/, "chateau-lte12"],
  [/lhg5ac|rblhgg5acd/, "lhg-5-ac"],
  [/sxt.*lte6|sxtsq.*lte/, "sxt-lte6"],
  [/maplite|rbmapl2nd/, "map-lite"],
];

/** The photo for a model name such as "RB951Ui-2HnD" or "hAP ax^3", or null when there is none. */
export function routerPhotoFor(model: string | null | undefined): string | null {
  const m = String(model ?? "").toLowerCase().replace(/^mikrotik\s+/, "").replace(/[^a-z0-9]/g, "");
  if (!m || m === "unknown") return null;
  const hit = PHOTOS.find(([re]) => re.test(m));
  return hit ? `/routers/${hit[1]}.webp` : null;
}

/** Ruijie Reyee and Cudy, by the model without its maker, version and signs. The photos are the ones of the shop. */
const OTHER_MAKES: Record<string, string> = {
  ap1300: "cu-ap1300-2-0",
  ap3000: "cu-ap3000-2-0",
  ap3000s: "cu-ap3000s-1-0",
  ap3600outdoor: "cu-ap3600-outdoor-1-0",
  ap3600wall: "cu-ap3600-wall-1-0",
  fs1006p: "cu-fs1006p-4-0",
  fs1010p: "cu-fs1010p-4-0",
  gs1005p: "cu-gs1005p-3-0",
  gs1010p: "cu-gs1010p-4-0",
  gs1018ps2: "cu-gs1018ps2-4-0",
  gs108d: "cu-gs108d-7-0",
  lt300: "cu-lt300-3-0",
  lt400outdoor: "cu-lt400-outdoor-2-0",
  lt500outdoor: "cu-lt500-outdoor-2-0",
  lt700: "cu-lt700-2-0",
  p5: "cu-p5-2-0",
  tr3000: "cu-tr3000-256mb-1-0",
  wb05: "cu-wb05-kit-1-0",
  wb5k: "cu-wb5k-kit-1-0",
  wr1200: "cu-wr1200-3-0",
  wr1300: "cu-wr1300-5-0",
  wr3000: "cu-wr3000-3-0",
  wr3000e: "cu-wr3000e-3-0",
  eg105gp: "rj-eg105g-p-v3",
  eg105g: "rj-eg105gv3",
  eg105gwx: "rj-eg105gwx",
  eg210gp: "rj-eg210g-p-v3",
  es105gd: "rj-es105gd",
  es108gd: "rj-es108gd",
  es205gcp: "rj-es205gc-p",
  es209gcp: "rj-es209gc-p",
  est100: "rj-est100",
  rap1260: "rj-rap1260",
  rap52od: "rj-rap52od",
  rap6202g: "rj-rap6202g",
  rap6260g: "rj-rap6260g",
  rap6260h: "rj-rap6260h",
  rap6262: "rj-rap6262",
  airmetro460g: "rj-rg-airmetro460g",
  eg310ghe: "rj-rg-eg310gh-e",
  es106fp: "rj-rg-es106f-p",
  es110fgp: "rj-rg-es110fg-p",
  es220gsp: "rj-rg-es220gs-p-v2",
  est310: "rj-rg-est310v2",
  est350: "rj-rg-est350v2",
  ew1200gpro: "rj-rg-ew1200g-pro",
  ew1800gxpro: "rj-rg-ew1800gxpro",
  ew300t: "rj-rg-ew300t",
  rap1200f: "rj-rg-rap1200f",
  rap2200e: "rj-rg-rap2200e",
  rap2200f: "rj-rg-rap2200f",
  rap2260: "rj-rg-rap2260",
  rap2260g: "rj-rg-rap2260g",
  rap62: "rj-rg-rap62",
  rap62od: "rj-rg-rap62-od",
  rap72: "rj-rg-rap72",
};

/** The photo of a Ruijie or Cudy device from its model or name, such as "RG-RAP2200(E)" or "AirMetro 460G". Only its own model: never a lookalike. */
export function otherPhotoFor(model: string | null | undefined): string | null {
  const m = String(model ?? "").toLowerCase().replace(/\b(ruijie|reyee|cudy|networks?)\b/g, "").replace(/\brg-/, "").replace(/\bv\d(\.\d)?\b/g, "").replace(/[^a-z0-9]/g, "").replace(/v\d$/, "");
  return Object.hasOwn(OTHER_MAKES, m) ? `/shop/${OTHER_MAKES[m]}.webp` : null;
}
