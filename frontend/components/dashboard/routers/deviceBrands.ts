// Brands added on the Routers page that run the customer login themselves and ask HotspotPro's login server
// (RADIUS). They never check in like a MikroTik, so what is known about them comes from who signs in.
import { RUIJIE_KINDS, type RouterInfo, type VgBrand } from "@/components/dashboard/data/dashboard-data";
import { normalizeMac } from "@/components/dashboard/context/useAccessPointState";

export type DeviceBrand = "Ruijie" | "TP-Link" | "Cudy";
type Kind = {
  label: string;
  short: string;
  series: string;
  /** Which login its setup steps use. */
  setup: VgBrand;
  /** Where its settings are typed in. */
  where: string;
  example: string;
  note?: string;
  /** The MAC address may be left out: the device is one of several behind a controller. */
  idOptional?: boolean;
};

export const DEVICE_BRANDS: Record<DeviceBrand, { page: string; logo?: string; id: "serial" | "mac"; firmware: string; kinds: Record<string, Kind> }> = {
  Ruijie: {
    page: "ruijie",
    logo: "/brands/ruijie.svg",
    id: "serial",
    firmware: "Upgrade it to the latest ReyeeOS in Ruijie Cloud before you start. Third-party login on a gateway needs ReyeeOS 2.237 or later; older firmware may not offer an external login page.",
    kinds: {
      gateway: { ...RUIJIE_KINDS.gateway, setup: "ruijie", where: "on the gateway", example: "e.g. Hostel EG105G" },
      router: { ...RUIJIE_KINDS.router, setup: "ruijie", where: "on the router", example: "e.g. Shop Reyee router" },
      ap: {
        ...RUIJIE_KINDS.ap, setup: "ruijie", where: "in Ruijie Cloud", example: "e.g. Hostel lobby AP",
        note: "For an access point on its own (no Ruijie gateway). It must be added to a project in Ruijie Cloud: the login settings are entered there, not on the access point. If your access points sit behind a Ruijie gateway, add the gateway instead.",
      },
    },
  },
  "TP-Link": {
    page: "tp-link",
    logo: "/brands/tplink.svg",
    id: "mac",
    firmware: "Update the device, and the Omada controller if you use one, to the latest version. The login used here needs Omada Controller 5.3.1 or later.",
    kinds: {
      gateway: {
        label: "Gateway", short: "TP-Link Omada gateway", series: "Omada ER gateways (e.g. ER605) with an Omada controller", setup: "omada", where: "in the Omada controller", example: "e.g. Hostel ER605", idOptional: true,
        note: "Add the gateway once. Its access points show on its Network Map by themselves when customers sign in through them.",
      },
      ap: {
        label: "Access points", short: "TP-Link Omada access points", series: "EAP access points with an Omada controller (OC200, software or cloud)", setup: "omada", where: "in the Omada controller", example: "e.g. Hall WiFi", idOptional: true,
        note: "Add one entry for the whole Omada site, not one for each access point. Each access point shows on the Network Map by itself when customers sign in through it.",
      },
      standalone: {
        label: "Access point alone", short: "TP-Link access point", series: "One EAP access point with no controller", setup: "eap", where: "on the access point", example: "e.g. Shop EAP225",
        note: "For an Omada EAP access point managed on its own web page. Home routers such as Archer have no external login page: put those behind a MikroTik instead.",
      },
    },
  },
  Cudy: {
    page: "cudy",
    id: "mac",
    firmware: "Open General Settings, then Firmware, and update before you start. Older firmware has no Captive Portal page.",
    kinds: {
      router: {
        label: "Router or gateway", short: "Cudy router", series: "Cudy routers with a Captive Portal page (e.g. WR1300, WR1500, WR3000, WR3600)", setup: "cudy", where: "on the router", example: "e.g. Shop Cudy WR3000",
        note: "The login covers the Cudy router's own Wi-Fi only. People on an access point wired behind it are not sent to the login page: use a MikroTik in front for that.",
      },
      ap: {
        label: "Access point", short: "Cudy access point", series: "Cudy access points with a Captive Portal page (e.g. AP1200, AP3600, AP11000)", setup: "cudy", where: "on the access point", example: "e.g. Hall Cudy AP3600",
        note: "It must be in Wireless Router mode with a Captive Portal page under General Settings. Cudy shows none for AP1300 and AP3000. If it is not there after updating, plug it in behind a MikroTik and it uses the MikroTik's login page.",
      },
    },
  },
};

export const isDeviceBrand = (v: unknown): v is DeviceBrand => typeof v === "string" && Object.hasOwn(DEVICE_BRANDS, v);
/** Any device known only from its sign-ins, virtual gateways included. */
export const isLoginDevice = (r: { vendor?: string }) => r.vendor === "Cloud" || isDeviceBrand(r.vendor);

export function kindKeyOf(router: RouterInfo): string {
  const kinds = isDeviceBrand(router.vendor) ? DEVICE_BRANDS[router.vendor].kinds : {};
  const key = router.vendor === "Ruijie" ? router.ruijieKind : router.deviceKind;
  return key && Object.hasOwn(kinds, key) ? key : Object.keys(kinds)[0];
}
export const kindOf = (router: RouterInfo): Kind | null => (isDeviceBrand(router.vendor) ? DEVICE_BRANDS[router.vendor].kinds[kindKeyOf(router)] : null);
export const deviceId = (r: RouterInfo) => (r.vendor === "Ruijie" ? (r.serialNumber ? `SN ${r.serialNumber}` : "") : r.deviceMac ? `MAC ${r.deviceMac}` : "");

const ACTIVE_MS = 30 * 60_000;
/** A customer used it in the last 30 minutes. */
export const inUse = (r: { lastActiveAt?: string }, now = Date.now()) => !!r.lastActiveAt && now - Date.parse(r.lastActiveAt) < ACTIVE_MS;

/** The serial number or MAC address as typed: the value to save, or what is wrong with it. */
export function checkDeviceId(brand: DeviceBrand, kind: Kind, raw: string, others: RouterInfo[]): { fields: { serialNumber?: string; deviceMac?: string } } | { error: string } {
  if (DEVICE_BRANDS[brand].id === "serial") {
    const sn = raw.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9-]{6,40}$/.test(sn)) return { error: "Enter the serial number (letters and numbers, from the label or Ruijie Cloud)." };
    if (others.some((r) => r.serialNumber === sn)) return { error: "A device with this serial number is already added." };
    return { fields: { serialNumber: sn } };
  }
  if (!raw.trim() && kind.idOptional) return { fields: { deviceMac: "" } };
  const mac = normalizeMac(raw);
  if (!mac) return { error: "Enter the MAC address from the label under the device, for example AC:84:C6:12:34:56." };
  if (others.some((r) => r.deviceMac === mac)) return { error: "A device with this MAC address is already added." };
  return { fields: { deviceMac: mac } };
}
