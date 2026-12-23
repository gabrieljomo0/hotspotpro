// Keep the captive portal reachable when the router has no internet.
//
// A phone joining Wi-Fi first asks DNS for a test site (connectivitycheck.gstatic.com,
// captive.apple.com…). With the router's internet down, the router can't resolve it, the phone never
// sends the test request, never meets the hotspot, and only says "no internet" — no portal, no way to
// dial a voucher (even though vouchers on the router would still work).
//
// So when the router's internet is really down, it answers EVERY name with its own hotspot address
// (one static DNS entry). The phone's test request reaches the hotspot, the login page opens, the site
// can't be reached so the on-router voucher form shows, and vouchers on the router still log in.
// When the internet is back the entry is removed straight away.
//
// "Really down": ping 8.8.8.8 AND an HTTP fetch of Cloudflare by IP both fail. Neither needs DNS, and
// requiring both means an ISP that blocks ping alone never trips it (that would break DNS for everyone).

const COMMENT = "HotspotPro offline";

/** RouterOS that sets :local hpNet true when the router can reach the internet (no DNS used). */
const ONLINE_TEST = `:local hpNet false; :do { :if ([/ping 8.8.8.8 count=2] > 0) do={ :set hpNet true } } on-error={ }; :if (!$hpNet) do={ :do { /tool fetch url="http://1.1.1.1/cdn-cgi/trace" output=none idle-timeout=3s; :set hpNet true } on-error={ } }`;

/** Every server profile that uses folder `from` moves to `to` (an Existing Router's own hotspots use our pages too). */
const swapAll = (from: string, to: string) =>
  `:foreach p in=[/ip hotspot profile find where name!="hotspotpro"] do={ :do { :if ([/ip hotspot profile get $p html-directory] = ${from}) do={ /ip hotspot profile set $p html-directory=${to}; :do { :local f [:parse ("/ip hotspot profile set " . $p . " html-directory-override=" . ${to})]; $f } on-error={ } } } on-error={ } }; /ip hotspot profile set [find where name=hotspotpro] html-directory=${to}`;

/** Run before the check-in: internet back → stop answering every name locally. */
export function offlineDnsClearCode(): string {
  // Also back from the "-offline" page folder to the normal one (site portal first).
  const onlinePages = `:do { :local d [/ip hotspot profile get [find where name=hotspotpro] html-directory]; :local i [:find $d "-offline"]; :if ([:typeof $i] = "num") do={ :local n [:pick $d 0 $i]; ${swapAll("$d", "$n")}; :do { :local f [:parse ("/ip hotspot profile set [find where name=hotspotpro] html-directory-override=" . $n)]; $f } on-error={ } } } on-error={ }`;
  return `:do { :if ([:len [/ip dns static find where comment="${COMMENT}"]] > 0) do={ ${ONLINE_TEST}; :if ($hpNet) do={ /ip dns static remove [find where comment="${COMMENT}"]; :do { /ip dns cache flush } on-error={ }; ${onlinePages}; :log info "HotspotPro: internet is back, normal DNS and portal again" } } } on-error={ }`;
}

/** Run when the check-in could not reach HotspotPro: no internet at all → answer every name locally. */
export function offlineDnsSetCode(): string {
  const hotspotIp = `:local a ""; :do { :set a [/ip hotspot profile get [find where name=hotspotpro] hotspot-address] } on-error={ }; :if ([:len $a] = 0) do={ :do { :local b [/ip address get [:pick [/ip address find where interface=hotspotpro-bridge] 0] address]; :set a [:pick $b 0 [:find $b "/"]] } on-error={ } }`;
  // Switch the hotspot to the "-offline" page folder (plain voucher form; the normal login page goes to
  // the website, which can't load now). The next successful check-in switches it back.
  const offlinePages = `:do { :local d [/ip hotspot profile get [find where name=hotspotpro] html-directory]; :if ([:len $d] > 0 && [:typeof [:find $d "-offline"]] = "nil" && [:len [/file find where name=($d . "-offline/login.html")]] > 0) do={ :local n ($d . "-offline"); ${swapAll("$d", "$n")}; :do { :local f [:parse ("/ip hotspot profile set [find where name=hotspotpro] html-directory-override=" . $d . "-offline")]; $f } on-error={ } } } on-error={ }`;
  return `:do { :if ([:len [/ip dns static find where comment="${COMMENT}"]] = 0) do={ ${ONLINE_TEST}; :if (!$hpNet) do={ ${hotspotIp}; :if ([:len $a] > 0) do={ /ip dns static add regexp=".*" address=$a ttl=10s comment="${COMMENT}"; :do { /ip dns cache flush } on-error={ }; ${offlinePages}; :log warning "HotspotPro: no internet, the portal shows the router voucher form" } } } } on-error={ }`;
}
