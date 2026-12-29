// RouterOS side of the network map: what the router reports every half minute, and the command an owner can
// paste on a MikroTik access point or point-to-point link so it reports who is on it. Both only read.
//
// One item per line, fields split by "|":
//   p|port|1 or 0|speed   s|own MAC   h|MAC|port (bridge table)   q|hotspot|interface
//   o|MAC|IP|hotspot (every device on the hotspot)   a|MAC|voucher|IP (signed in)
//   l|MAC|IP|option 82 remote|option 82 circuit|name (DHCP)   i|identity  m|model  w|MAC|radio|signal|band
//   n|interface|address   g|interface|gateway (addresses of the router, and who gives it the internet)
//   b|interface|bytes in|bytes out   u|MAC|bytes in|bytes out (counted since they started; two reports give the speed)
//   r|1 (this router has Wi-Fi of its own, so its w lines say who is really in range)

import { optionalRos } from "./routeros";

const EVERY = "30s";
const quoted = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;
const NL = `"\\n"`;
/** Goes through a menu's rows, adding a line for each while the report stays under `max` letters. */
const each = (list: string, max: number, body: string) => `:do { :foreach h in=[${list}] do={ :if ([:len $o] < ${max}) do={ ${body} } } } on-error={ }; `;
const own = (max: number) => each("/interface print as-value", max, `:if ([:len ($h->"mac-address")] > 0) do={ :set o ($o . "s|" . ($h->"mac-address") . ${NL}) }`);
const bridge = (max: number) =>
  each("/interface bridge host print as-value where local=no", max, `:local p ($h->"on-interface"); :if ([:len $p] = 0) do={ :set p ($h->"interface") }; :set o ($o . "h|" . ($h->"mac-address") . "|" . $p . ${NL})`);

function scheduler(name: string, comment: string, event: string): string {
  const q = quoted(event);
  return `:do { :if ([:len [/system scheduler find where name=${name}]] = 0) do={ /system scheduler add name=${name} interval=${EVERY} start-time=startup policy=ftp,reboot,read,write,policy,test comment="${comment}" on-event=${q} } else={ :if ([/system scheduler get [find where name=${name}] on-event] != ${q}) do={ /system scheduler set [find where name=${name}] on-event=${q} interval=${EVERY} disabled=no } } } on-error={ :log warning "HotspotPro: the network map report could not be set" }`;
}

const SCHEDULER = "hotspotpro-map";

/** Check-in lines: switched on where the network map is used, taken off again where it is not. */
export function networkMapLines(origin: string, token: string, on: boolean): string[] {
  if (!on) return [`:do { /system scheduler remove [find where name=${SCHEDULER}] } on-error={ }`];
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  const event =
    `:local o ""; ` +
    `:do { :foreach i in=[/interface ethernet find] do={ :local u 0; :local r ""; :local n [/interface ethernet get $i name]; :if ([/interface get [find where name=$n] running]) do={ :set u 1; :do { :set r ([/interface ethernet monitor $i once as-value]->"rate") } on-error={ } }; :set o ($o . "p|" . $n . "|" . $u . "|" . $r . ${NL}) } } on-error={ }; ` +
    own(4000) +
    each("/ip address print as-value where disabled=no", 4500, `:set o ($o . "n|" . ($h->"interface") . "|" . ($h->"address") . ${NL})`) +
    each("/ip dhcp-client print as-value where status=bound", 4800, `:set o ($o . "g|" . ($h->"interface") . "|" . ($h->"gateway") . ${NL})`) +
    wifiLines(12000) +
    each("/ip hotspot print as-value", 5000, `:set o ($o . "q|" . ($h->"name") . "|" . ($h->"interface") . ${NL})`) +
    // One by one: "print as-value" leaves this menu's rows without names on some routers (seen on a hAP ax S, RouterOS 7).
    `:do { :foreach i in=[/ip hotspot active find] do={ :if ([:len $o] < 18000) do={ :do { :set o ($o . "a|" . [/ip hotspot active get $i mac-address] . "|" . [/ip hotspot active get $i user] . "|" . [/ip hotspot active get $i address] . ${NL}) } on-error={ } } } } on-error={ }; ` +
    bridge(32000) +
    each("/ip hotspot host print as-value where bypassed=no", 44000, `:set o ($o . "o|" . ($h->"mac-address") . "|" . ($h->"address") . "|" . ($h->"server") . ${NL})`) +
    each("/ip dhcp-server lease print as-value where status=bound", 58000, `:local n ($h->"host-name"); :if ([:len $n] = 0) do={ :do { :set n [/ip dhcp-server lease get ($h->".id") host-name] } on-error={ } }; :set o ($o . "l|" . ($h->"mac-address") . "|" . ($h->"address") . "|" . ($h->"agent-remote-id") . "|" . ($h->"agent-circuit-id") . "|" . $n . ${NL})`) +
    // Last, so a full report never loses people for it. Someone who leaves meanwhile is passed over.
    `:do { :foreach i in=[/interface find where type~"^(ether|wlan|wifi)"] do={ :if ([:len $o] < 62000) do={ :set o ($o . "b|" . [/interface get $i name] . "|" . [/interface get $i rx-byte] . "|" . [/interface get $i tx-byte] . ${NL}) } } } on-error={ }; ` +
    `:do { :foreach i in=[/ip hotspot active find] do={ :if ([:len $o] < 63000) do={ :do { :set o ($o . "u|" . [/ip hotspot active get $i mac-address] . "|" . [/ip hotspot active get $i bytes-in] . "|" . [/ip hotspot active get $i bytes-out] . ${NL}) } on-error={ } } } } on-error={ }; ` +
    `:do { /tool fetch url="${origin}/api/provision/${token}/map" http-method=post http-header-field="Content-Type: text/plain" http-data=$o keep-result=no${tls} } on-error={ }`;
  return [
    `# HotspotPro network map: which device is on which port (only reads)`,
    // A router set up on the same network as the shop's own only listened for devices on its admin ports.
    // Listen on the customer ports too, without opening WinBox there.
    optionalRos(`:if ([/ip neighbor discovery-settings get discover-interface-list] = "hotspotpro-admin") do={ :if ([:len [/interface list find where name=hotspotpro-seen]] = 0) do={ /interface list add name=hotspotpro-seen include=hotspotpro-admin comment="HotspotPro network map" }; :if ([:len [/interface list member find where list=hotspotpro-seen]] = 0) do={ /interface list member add list=hotspotpro-seen interface=hotspotpro-bridge }; /ip neighbor discovery-settings set discover-interface-list=hotspotpro-seen }`),
    scheduler(SCHEDULER, "HotspotPro network map", event),
  ];
}

/** Who is on the device's own Wi-Fi, into the global hpMapW ("r|1" first where there is Wi-Fi at all). */
const wifiLines = (max: number) => {
  const of = (menu: string) =>
    optionalRos(`:global hpMapW; :local n [/interface ${menu} print as-value]; :if ([:len $n] > 0 && [:len $hpMapW] = 0) do={ :set hpMapW ("r|1" . ${NL}) }; :foreach h in=[/interface ${menu} registration-table print as-value] do={ :if ([:len $hpMapW] < ${max}) do={ :local s ($h->"signal"); :if ([:len $s] = 0) do={ :set s ($h->"signal-strength") }; :set hpMapW ($hpMapW . "w|" . ($h->"mac-address") . "|" . ($h->"interface") . "|" . $s . "|" . ($h->"band") . ${NL}) } }`);
  return `:global hpMapW ""; ${of("wifi")}; ${of("wifiwave2")}; ${of("wireless")}; :set o ($o . $hpMapW); `;
};

/** Pasted by the owner into the Terminal of a MikroTik access point or link. */
export function deviceScript(origin: string, key: string): string {
  const tls = origin.startsWith("https:") ? " check-certificate=no" : "";
  const event =
    `:local o ("i|" . [/system identity get name] . ${NL}); :do { :set o ($o . "m|" . [/system resource get board-name] . ${NL}) } on-error={ }; ` +
    own(4000) +
    wifiLines(20000) +
    bridge(50000) +
    `:do { /tool fetch url="${origin}/api/map/${key}" http-method=post http-header-field="Content-Type: text/plain" http-data=$o keep-result=no${tls} } on-error={ }`;
  return [
    // It needs an address of its own to reach the site. Nothing is changed on a device that already has a way out.
    `:do { :if ([:len [/ip route find where dst-address=0.0.0.0/0]] = 0 && [:len [/ip dhcp-client find]] = 0 && [:len [/interface bridge find]] > 0) do={ /ip dhcp-client add interface=[/interface bridge get [:pick [/interface bridge find] 0] name] disabled=no comment="HotspotPro network map" } } on-error={ }`,
    scheduler("hotspotpro-map-device", "HotspotPro network map", event),
    `:put "HotspotPro: done. This device shows on the network map within a minute."`,
  ].join("\n");
}
