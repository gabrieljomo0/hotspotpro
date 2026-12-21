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
