// Equipment the Shop starts with besides the first suggestions in shop.ts: MikroTik, Ruijie Reyee and Cudy models
// (names, facts and photos from each maker's own product page), cables and tools, and a few bundles.
// The other makers, and further models of these three, are in shopCatalog.ts; CCTV and branded cable in shopCctv.ts.
// Some have a suggested price. The super admin accepts or types one under Super admin → Shop, and only then is it on sale.

import { AP, CABLE, GRANDSTREAM, LINK, MORE_CUDY, MORE_MIKROTIK, MORE_RUIJIE, MOUNT, NO_PHOTO, POWER, R, STARLINK, SUGGESTED, SW, TENDA, TPLINK, UBIQUITI, type Model } from "./shopCatalog";
import { CABLE_MAKERS, DAHUA, HIKVISION, NO_CCTV_PHOTO } from "./shopCctv";
import type { ShopProductRecord } from "./store";

const MIKROTIK: Model[] = [
  ["mt-hap-ax-s", "MikroTik hAP ax S", R, "Dual-band WiFi 6 router with a triple-chain 5 GHz radio and 5 gigabit ports."],
  ["mt-hap-ax-lite", "MikroTik hAP ax lite", R, "Small, low-cost WiFi 6 (2.4 GHz) router for a home or a kiosk."],
  ["mt-hap-ac3", "MikroTik hAP ac3", R, "Dual-band router with 5 gigabit ports and external high-gain antennas."],
  ["mt-hex-2024", "MikroTik hEX refresh", R, "The newer hEX: wired 5-port gigabit router with a faster ARM processor and more memory."],
  ["mt-hex-s", "MikroTik hEX S", R, "Wired router with 5 gigabit ports and an SFP port for fibre."],
  ["mt-l009uigs-2haxd-in", "MikroTik L009 with WiFi", R, "Wired gigabit router with built-in 2.4 GHz WiFi 6 and external antennas."],
  ["mt-l009uigs-rm", "MikroTik L009 (rack)", R, "Gigabit router for a rack, up to 4 times faster than the RB2011."],
  ["mt-rb3011uias-rm", "MikroTik RB3011", R, "Rack router with 10 gigabit ports, SFP, USB 3.0 and an LCD."],
  ["mt-rb1100ahx4", "MikroTik RB1100AHx4", R, "Powerful rack router with 13 gigabit ports for schools, hostels and ISPs."],
  ["mt-ccr2116-12g-4splus", "MikroTik CCR2116", R, "16-core cloud core router with 12 gigabit and 4 SFP+ ports for ISPs."],
  ["mt-chateaulte18-ax", "MikroTik Chateau LTE18 ax", R, "4G SIM router with WiFi 6 and a 2.5 Gb port."],
  ["mt-chateau-5g-r17-ax", "MikroTik Chateau 5G R17 ax", R, "5G SIM router with WiFi 6 and eSIM support."],
  ["mt-ltap-lte6-kit", "MikroTik LtAP LTE6 kit", R, "Tough 4G SIM router with GPS for buses, boats and outdoor use."],
  ["mt-cap-xl-ac", "MikroTik cAP XL ac", AP, "Dual-band ceiling access point with a stronger antenna for more reach."],
  ["mt-mantbox-ax-15s", "MikroTik mANTBox ax 15s", AP, "Outdoor dual-band WiFi 6 base station with a sector antenna, for open areas and communities."],
  ["mt-mantbox-52-15s", "MikroTik mANTBox 52 15s", AP, "Outdoor dual-band base station with a sector antenna, PoE, gigabit and SFP."],
  ["mt-netmetal-ax", "MikroTik NetMetal ax", AP, "Very tough long-range outdoor WiFi 6 access point. Antennas are fitted separately."],
  ["mt-rbomnitikpg-5hacd", "MikroTik OmniTIK 5 PoE ac", AP, "Outdoor 5 GHz access point covering all round (360°), with 5 gigabit PoE-out ports."],
  ["mt-rbgroove52hpnr2", "MikroTik Groove 52", AP, "Small outdoor 2.4 or 5 GHz device that screws straight onto an antenna."],
  ["mt-sxtsq-5-ac", "MikroTik SXTsq 5 ac", LINK, "Small outdoor 5 GHz device with a 16 dBi antenna and gigabit port, to link buildings."],
  ["mt-sxtsq-5ax", "MikroTik SXTsq 5 ax", LINK, "Compact outdoor WiFi 6 (5 GHz) device with a 16 dBi antenna for masts, poles and roofs."],
  ["mt-rbdynadishg-5hacdr3", "MikroTik DynaDish 5", LINK, "5 GHz dish with a 25 dBi antenna for long point-to-point links."],
  ["mt-netbox-5-ax", "MikroTik NetBox 5 ax", LINK, "Outdoor 5 GHz WiFi 6 radio for access point or point-to-point use with your own antenna."],
  ["mt-wireless-wire", "MikroTik Wireless Wire (pair)", LINK, "Ready-paired 60 GHz link: 1 Gbps between two buildings without a cable."],
  ["mt-cube-lite60", "MikroTik Cube Lite60", LINK, "Low-cost 60 GHz device for places where the usual WiFi bands are crowded."],
  ["mt-crs112-8p-4s-in", "MikroTik CRS112 PoE switch", SW, "8 gigabit ports with PoE out and 4 SFP slots. Powers access points and cameras."],
  ["mt-css610-8p-2s-in", "MikroTik CSS610 PoE switch", SW, "8 gigabit PoE-out ports and 2 SFP+ (10 Gb) ports."],
  ["mt-css326-24g-2splusrm", "MikroTik CSS326 24-port switch", SW, "24 gigabit ports and 2 SFP+ ports in a rack case."],
  ["mt-crs310-8g-2s-in", "MikroTik CRS310 2.5G switch", SW, "8 ports of 2.5 Gb and 2 SFP+ (10 Gb) ports."],
  ["mt-rb260gsp", "MikroTik RB260GSP PoE switch", SW, "Small 5-port gigabit switch with PoE out and an SFP slot."],
  ["mt-netpower-lite-7r", "MikroTik netPower Lite 7R", SW, "Outdoor switch powered by the customer's side (reverse PoE), with gigabit and SFP+ ports."],
  ["mt-rbgpoe", "MikroTik gigabit PoE injector", POWER, "Sends power over the network cable to gigabit devices. Power supply not included."],
  ["mt-rbpoe", "MikroTik PoE injector 10/100", POWER, "Sends power over the network cable to 10/100 Mbps devices. Power supply not included."],
  ["mt-48v2a96w", "MikroTik 48 V 96 W power supply", POWER, "48 V 2 A power supply with plug, for PoE switches and routers."],
  ["mt-gper", "MikroTik GPeR cable extender", CABLE, "Joins two gigabit cable runs to go past the 100 m limit, without a power socket."],
  ["mt-s-rj01", "MikroTik S-RJ01 SFP to RJ45", CABLE, "Turns an SFP slot into a normal network port (10/100/1000)."],
  ["mt-s-85dlc05d-180", "MikroTik S-85DLC05D fibre module", CABLE, "SFP module for multi-mode fibre up to 550 m."],
  ["mt-lhg-mount", "MikroTik LHG pole mount", MOUNT, "Metal pole mount for LHG dishes."],
];

const RUIJIE: Model[] = [
  ["rj-eg105gv3", "Ruijie Reyee EG105G-V3 router", R, "5-port gigabit business router managed from Ruijie Cloud, with load balancing."],
  ["rj-eg105g-p-v3", "Ruijie Reyee EG105G-P-V3 PoE router", R, "5-port gigabit cloud router that also powers access points over the cable."],
  ["rj-eg210g-p-v3", "Ruijie Reyee EG210G-P-V3 PoE router", R, "10-port gigabit cloud router with PoE, for bigger sites."],
  ["rj-rg-eg310gh-e", "Ruijie Reyee EG310GH-E router", R, "10-port office router with 1.5 Gbps throughput and VPN."],
  ["rj-eg105gwx", "Ruijie Reyee EG105GW-X WiFi 6 router", R, "All-in-one WiFi 6 AX3000 business router with Reyee Mesh."],
  ["rj-rg-ew1200g-pro", "Ruijie Reyee EW1200G PRO", R, "Dual-band 1300M gigabit home router with 6 antennas."],
  ["rj-rg-ew1800gxpro", "Ruijie Reyee EW1800GX PRO", R, "WiFi 6 1800M dual-band gigabit mesh router."],
  ["rj-rg-ew300t", "Ruijie Reyee EW300T 4G router", R, "4G SIM router with N300 WiFi and 4 external antennas, up to 150 Mbps."],
  ["rj-rg-rap2200e", "Ruijie Reyee RAP2200(E)", AP, "WiFi 5 dual-band ceiling access point, 1267 Mbps."],
  ["rj-rg-rap2200f", "Ruijie Reyee RAP2200(F)", AP, "WiFi 5 dual-band ceiling access point, 1267 Mbps."],
  ["rj-rg-rap2260g", "Ruijie Reyee RAP2260(G)", AP, "WiFi 6 AX1800 ceiling access point for busy rooms."],
  ["rj-rg-rap2260", "Ruijie Reyee RAP2260", AP, "WiFi 6 AX3000 ceiling access point with a 2.5 Gb uplink."],
  ["rj-rg-rap62", "Ruijie Reyee RAP62", AP, "Compact WiFi 6 AX1800 ceiling access point."],
  ["rj-rg-rap72", "Ruijie Reyee RAP72", AP, "WiFi 7 BE3600 ceiling access point with a 2.5 Gb port."],
  ["rj-rg-rap1200f", "Ruijie Reyee RAP1200(F)", AP, "WiFi 5 wall access point for hotel and hostel rooms."],
  ["rj-rap1260", "Ruijie Reyee RAP1260", AP, "WiFi 6 AX3000 wall access point for hotel and hostel rooms."],
  ["rj-rap52od", "Ruijie Reyee RAP52-OD outdoor", AP, "WiFi 5 AC1300 outdoor access point, IP65, for a wall or pole."],
  ["rj-rg-rap62-od", "Ruijie Reyee RAP62-OD outdoor", AP, "WiFi 6 AX3000 indoor and outdoor access point, IP65, for a wall or pole."],
  ["rj-rap6202g", "Ruijie Reyee RAP6202(G) outdoor", AP, "WiFi 5 AC1300 outdoor access point covering all round, IP68."],
  ["rj-rap6260g", "Ruijie Reyee RAP6260(G) outdoor", AP, "WiFi 6 AX1800 outdoor access point covering all round, IP68, with a fibre port."],
  ["rj-rap6262", "Ruijie Reyee RAP6262 outdoor", AP, "WiFi 6 AX3000 outdoor access point covering all round, IP68, with a fibre port."],
  ["rj-rap6260h", "Ruijie Reyee RAP6260(H) outdoor", AP, "WiFi 6 AX6000 outdoor access point for crowded places such as markets and stadiums."],
  ["rj-est100", "Ruijie Reyee EST100-E bridge (pair)", LINK, "2.4 GHz wireless bridge pair, up to 500 m."],
  ["rj-rg-est310v2", "Ruijie Reyee EST310 V2 bridge (pair)", LINK, "Ready-paired 5 GHz wireless bridge, up to 1 km."],
  ["rj-rg-est350v2", "Ruijie Reyee EST350 V2 bridge (pair)", LINK, "Ready-paired 5 GHz wireless bridge, up to 5 km."],
  ["rj-rg-airmetro460g", "Ruijie Reyee AirMetro460G", LINK, "Long-distance 5 GHz wireless bridge dish, up to 15 km point to point."],
  ["rj-es105gd", "Ruijie Reyee ES105GD switch", SW, "5-port gigabit switch, plug and play."],
  ["rj-es108gd", "Ruijie Reyee ES108GD switch", SW, "8-port gigabit switch, plug and play."],
  ["rj-es205gc-p", "Ruijie Reyee ES205GC-P PoE switch", SW, "5-port gigabit cloud switch, 4 ports with PoE+."],
  ["rj-es209gc-p", "Ruijie Reyee ES209GC-P PoE switch", SW, "9-port gigabit cloud switch, 8 ports with PoE+."],
  ["rj-rg-es220gs-p-v2", "Ruijie Reyee ES220GS-P PoE switch", SW, "20-port gigabit cloud PoE switch with 2 SFP ports."],
  ["rj-rg-es106f-p", "Ruijie Reyee ES106F-P PoE switch", SW, "6-port 10/100 Mbps PoE switch."],
  ["rj-rg-es110fg-p", "Ruijie Reyee ES110FG-P PoE switch", SW, "8-port 10/100 Mbps PoE switch with 2 gigabit ports."],
];

const CUDY: Model[] = [
  ["cu-wr1200-3-0", "Cudy WR1200 router", R, "Dual-band AC1200 router for internet up to 100 Mbps."],
  ["cu-wr1300-5-0", "Cudy WR1300 router", R, "Dual-band AC1200 gigabit router with Cudy Mesh."],
  ["cu-wr3000-3-0", "Cudy WR3000 WiFi 6 router", R, "WiFi 6 AX3000 mesh router with 4 gigabit ports."],
  ["cu-wr3000e-3-0", "Cudy WR3000E WiFi 6 router", R, "WiFi 6 AX3000 mesh router with 5 gigabit ports."],
  ["cu-tr3000-256mb-1-0", "Cudy TR3000 mini router", R, "Small USB-C powered WiFi 6 router with a 2.5 Gb port, easy to carry."],
  ["cu-lt300-3-0", "Cudy LT300 4G router", R, "Put in a SIM card and get online. N300 WiFi, USB-C power."],
  ["cu-lt700-2-0", "Cudy LT700 4G router", R, "4G Cat 6 router with two SIM slots, AC1200 WiFi and 4 gigabit ports."],
  ["cu-lt400-outdoor-2-0", "Cudy LT400 Outdoor 4G router", R, "Outdoor 4G router for a pole or wall, IP65, N300 WiFi, powered over the cable."],
  ["cu-lt500-outdoor-2-0", "Cudy LT500 Outdoor 4G router", R, "Outdoor 4G router for a pole or wall, IP65, dual-band AC1200 WiFi."],
  ["cu-p5-2-0", "Cudy P5 5G router", R, "5G SIM router with WiFi 6 AX3000 and two SIM slots."],
  ["cu-ap1300-2-0", "Cudy AP1300", AP, "AC1200 dual-band wall or ceiling access point for offices, classrooms and hotels."],
  ["cu-ap3000s-1-0", "Cudy AP3000S", AP, "WiFi 6 AX3000 wall or ceiling access point with a gigabit port."],
  ["cu-ap3000-2-0", "Cudy AP3000", AP, "WiFi 6 AX3000 wall or ceiling access point with a 2.5 Gb port."],
  ["cu-ap3600-wall-1-0", "Cudy AP3600 Wall", AP, "WiFi 7 in-wall access point for each room, with 5 network ports."],
  ["cu-ap3600-outdoor-1-0", "Cudy AP3600 Outdoor", AP, "WiFi 7 high-power outdoor access point for a pole or wall, IP65, powered over the cable."],
  ["cu-wb05-kit-1-0", "Cudy WB05 bridge kit (pair)", LINK, "2.4 GHz wireless bridge pair, up to 500 m."],
  ["cu-wb5k-kit-1-0", "Cudy WB5K bridge kit (pair)", LINK, "5 GHz wireless bridge pair, up to 5 km."],
  ["cu-gs108d-7-0", "Cudy GS108D switch", SW, "8-port gigabit desktop switch with USB-C power."],
  ["cu-gs1005p-3-0", "Cudy GS1005P PoE switch", SW, "5-port gigabit PoE+ switch with a 60 W power supply."],
  ["cu-gs1010p-4-0", "Cudy GS1010P PoE switch", SW, "8 gigabit PoE+ ports and 2 gigabit uplinks, 120 W."],
  ["cu-gs1018ps2-4-0", "Cudy GS1018PS2 PoE switch", SW, "16 gigabit PoE+ ports for a rack, 200 W, with 2 SFP slots."],
  ["cu-fs1006p-4-0", "Cudy FS1006P PoE switch", SW, "6-port 10/100 Mbps PoE+ switch, 65 W, with a 250 m extended range mode."],
  ["cu-fs1010p-4-0", "Cudy FS1010P PoE switch", SW, "8 PoE+ ports (10/100 Mbps) and 2 uplinks, 120 W."],
  ["cu-poe200h-1-0", "Cudy POE200H PoE injector", POWER, "2.5 Gb PoE injector, up to 30 W over the network cable."],
  ["cu-poe20-1-0", "Cudy POE20 PoE extender", POWER, "Splits one PoE cable into two and carries each 100 m further."],
  ["cu-sm100gsa-20-1-0", "Cudy fibre module, 20 km", CABLE, "SFP module for single-mode fibre up to 20 km."],
  ["cu-dac10g-1m-1-0", "Cudy 10G cable, 1 m (SFP+)", CABLE, "Short 10 Gb cable to join two switches or servers."],
];

const OTHER: Model[] = [
  ["cable-box", "CAT6 outdoor cable, per metre", CABLE, "Outdoor CAT6 network cable, cut to the length you need. Order 1 for each metre."],
  ["cable-box", "CAT5e network cable, 305 m box", CABLE, "Indoor CAT5e cable for shorter runs."],
  ["patch-cable", "Ethernet cable, 1 m", CABLE, "Ready-made network cable with a plug at each end."],
  ["patch-cable", "Ethernet cable, 3 m", CABLE, "Ready-made network cable with a plug at each end."],
  ["patch-cable", "Ethernet cable, 10 m", CABLE, "Ready-made network cable with a plug at each end."],
  ["patch-cable", "Ethernet cable, 20 m", CABLE, "Ready-made network cable with a plug at each end."],
  ["crimper", "RJ45 crimping tool", CABLE, "For fitting RJ45 connectors on network cable."],
  ["cabinet", "Wall network cabinet", MOUNT, "Lockable wall cabinet that keeps the router and switches safe."],
  ["pole", "Pole for an outdoor access point", MOUNT, "Metal pole to raise an outdoor access point or wireless bridge."],
];

const seed = { price: 0, stock: null, starter: true as const, show: true, createdAt: "2026-12-27T00:00:00.000Z" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 34);
const WITHOUT = new Set([...NO_PHOTO, ...NO_CCTV_PHOTO]);
const rows = (list: Model[], brand?: string, photos = true): ShopProductRecord[] =>
  list.map(([photo, name, category, description]) => ({ ...seed, price: (brand && SUGGESTED[photo]) || 0, id: `sp_m_${brand ? photo : slug(name)}`, name, category, brand, description, photoUrl: !photos || WITHOUT.has(photo) ? undefined : `/shop/${photo}.webp` }));

const bundle = (id: string, name: string, description: string, photoUrl: string, parts: Array<[string, number]>): ShopProductRecord => ({
  ...seed, id: `sp_m_bundle-${id}`, name, category: "Bundles", description, photoUrl, bundle: parts.map(([productId, qty]) => ({ productId, qty })),
});

/** Every model above, plus bundles made of them and of the first suggestions. */
export const SHOP_MODELS: ShopProductRecord[] = [
  bundle("shop", "Shop or café hotspot bundle", "Everything for one room: a dual-band router that is also the access point, and the cables.", "/routers/hap-ac2.webp",
    [["sp_start_hap-ac2", 1], ["sp_m_ethernet-cable-3-m", 2]]),
  bundle("hostel", "Hostel hotspot bundle", "A wired router, a PoE switch and 4 ceiling access points, with cable and connectors.", "/shop/rj-rg-rap2200e.webp",
    [["sp_start_hex", 1], ["sp_m_cu-gs1005p-3-0", 1], ["sp_m_rj-rg-rap2200e", 4], ["sp_start_cat6-305", 1], ["sp_start_rj45-100", 1]]),
  bundle("outdoor", "Community outdoor bundle", "A router and 2 outdoor access points on poles, joined by a wireless bridge.", "/shop/rj-rap52od.webp",
    [["sp_start_hex", 1], ["sp_m_rj-rap52od", 2], ["sp_m_rj-rg-est310v2", 1], ["sp_m_pole-for-an-outdoor-access-point", 2], ["sp_start_cat6-305", 1]]),
  ...rows([...MIKROTIK, ...MORE_MIKROTIK], "MikroTik"),
  ...rows([...RUIJIE, ...MORE_RUIJIE], "Ruijie Reyee"),
  ...rows([...CUDY, ...MORE_CUDY], "Cudy"),
  ...rows(UBIQUITI, "Ubiquiti"),
  ...rows(STARLINK, "Starlink"),
  ...rows(TPLINK, "TP-Link"),
  ...rows(TENDA, "Tenda"),
  ...rows(GRANDSTREAM, "Grandstream"),
  ...rows(HIKVISION, "Hikvision"),
  ...rows(DAHUA, "Dahua"),
  ...CABLE_MAKERS.flatMap(([brand, list]) => rows(list, brand, false)),
  ...rows(OTHER),
];
