// What the router does when a customer's hotspot session ends (time or data used up, admin sign-out,
// or the customer logs out). It is the user profiles' on-logout code.
//
// RouterOS runs on-logout as script CODE with $user and $"mac-address" set. HotspotPro used to put a
// script NAME there ("hotspotpro-logout"), which RouterOS tried to run as a command, so the cookies
// were never cleared: a phone that came back was not treated as new and the portal did not show
// until the customer forgot the network (which gives the phone a new MAC address).
//
// Only when the voucher is FINISHED (its time or data on the router is used up, it was removed, or
// the user was blocked): clear that phone's login cookies, then drop it from the Wi-Fi for a moment.
// The phone reconnects by itself, checks the internet, meets the login page and shows the portal
// (iPhone opens it, Android shows "Sign in to Wi-Fi network") - no "forget network" needed.
//
// A package that slows down after its data has a second profile, "<profile> hpslow": at the data limit the router itself
// moves the voucher there and lifts that limit. The cookie stays, so the phone signs straight back in, at the slow speed. Only with a time limit,
// or it would never end.
//
// Any other logout (screen off for the idle timeout, out of range for the keepalive) keeps the
// cookie and the Wi-Fi, so the phone is logged straight back in when it talks again.
// Cloud (RADIUS) vouchers have no local user: the server sends the same clean-up when one runs out.
// Each Wi-Fi menu is parsed at run time, so a router without wifiwave2 or wireless is not affected.

/** Name ending of the slow twin of a package's user profile. */
export const SLOW_SUFFIX = " hpslow";

const SOURCE = [
  `:local mac $"mac-address"; :local user $user; :local hpDone false;`,
  // Each check on its own: a voucher without a time limit (or without a data limit) must not stop the other check.
  `:local u ""; :do { :set u [/ip hotspot user find where name=$user] } on-error={ };`,
  `:if ([:len $u] > 0) do={`,
  `:do { :if ([/ip hotspot user get $u disabled]) do={ :set hpDone true } } on-error={ };`,
  `:do { :local lu [/ip hotspot user get $u limit-uptime]; :if ($lu > 0s && [/ip hotspot user get $u uptime] >= $lu) do={ :set hpDone true } } on-error={ };`,
  `:do { :local lb [/ip hotspot user get $u limit-bytes-total]; :if ($lb > 0 && ([/ip hotspot user get $u bytes-in] + [/ip hotspot user get $u bytes-out]) >= $lb) do={ :local sp ([/ip hotspot user get $u profile] . "${SLOW_SUFFIX}"); :if ([/ip hotspot user get $u limit-uptime] > 0s && [:len [/ip hotspot user profile find where name=$sp]] > 0) do={ /ip hotspot user set $u profile=$sp limit-bytes-total=0 } else={ :set hpDone true } } } on-error={ };`,
  `};`,
  `:if ($hpDone) do={`,
  `:if ([:len $mac] > 0) do={ :do { /ip hotspot cookie remove [find where mac-address=$mac] } on-error={ } };`,
  `:if ([:len $user] > 0) do={ :do { /ip hotspot cookie remove [find where user=$user] } on-error={ } };`,
  `:if ([:len $mac] > 0) do={ :foreach m in={"/interface wifi";"/interface wifiwave2";"/interface wireless"} do={ :do { :local f [:parse ($m . " registration-table remove [find where mac-address=" . $mac . "]")]; $f } on-error={ } } }`,
  `}`,
].join(" ");

/**
 * Script for a voucher that just ran out (used by the server for cloud vouchers): sign it out, clear
 * its cookies and drop the phone off the Wi-Fi so the portal pops up when it reconnects.
 */
export function usedUpReleaseScript(user: string, mac: string): string {
  const u = `"${user.replace(/[^A-Za-z0-9_-]/g, "")}"`;
  const m = /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/.test(mac) ? mac.toUpperCase() : "";
  return [
    `# hotspotpro-action:kick-user`,
    `:do { /ip hotspot active remove [find where user=${u}] } on-error={ }`,
    `:do { /ip hotspot cookie remove [find where user=${u}] } on-error={ }`,
    ...(m
      ? [
          `:do { /ip hotspot cookie remove [find where mac-address=${m}] } on-error={ }`,
          // The router forgets the phone too, so its next question to the internet is answered with the login page.
          `:do { /ip hotspot host remove [find where mac-address=${m}] } on-error={ }`,
          `:foreach hpM in={"/interface wifi";"/interface wifiwave2";"/interface wireless"} do={ :do { :local f [:parse ($hpM . " registration-table remove [find where mac-address=${m}]")]; $f } on-error={ } }`,
        ]
      : []),
  ].join("\n") + "\n";
}

// "One device at a time, newest takes over": when a phone logs in, any other phone on the same
// voucher is signed out and its login cookie removed (so it does not log itself straight back in).
const TAKEOVER_SOURCE = [
  `:local mac $"mac-address"; :local user $user;`,
  `:if ([:len $user] > 0 && [:len $mac] > 0) do={`,
  `:foreach a in=[/ip hotspot active find where user=$user] do={`,
  `:local m ""; :do { :set m [/ip hotspot active get $a mac-address] } on-error={ };`,
  `:if ([:len $m] > 0 && $m != $mac) do={ :do { /ip hotspot cookie remove [find where mac-address=$m] } on-error={ }; :do { /ip hotspot active remove $a } on-error={ } }`,
  `} }`,
].join(" ");

function quoted(source: string) {
  return `"${source.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;
}

/** The on-login code for "newest device takes over" profiles, as a RouterOS quoted string. */
export const LOGIN_TAKEOVER = quoted(TAKEOVER_SOURCE);

/** The on-logout code as a RouterOS quoted string. */
export const LOGOUT_ON_EVENT = quoted(SOURCE);

/**
 * One line: every hotspot user profile gets the logout code (only rewritten where it differs, so the
 * router log stays quiet). Run after profiles are created.
 */
export function logoutApplyLine(): string {
  return `:do { :foreach p in=[/ip hotspot user profile find] do={ :if ([/ip hotspot user profile get $p on-logout] != ${LOGOUT_ON_EVENT}) do={ /ip hotspot user profile set $p on-logout=${LOGOUT_ON_EVENT} } } } on-error={ :log warning "HotspotPro: could not set the logout action on User Profiles" }`;
}
