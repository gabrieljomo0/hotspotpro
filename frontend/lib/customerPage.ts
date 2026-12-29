/**
 * The WiFi login page a customer's phone opens (it carries the router's token), or a scanned voucher. Nobody is signed in there, so the
 * dashboard's own data is not asked for: two requests fewer each time a phone joins the WiFi.
 */
export function onCustomerPage(): boolean {
  if (typeof window === "undefined") return false;
  const { pathname, search } = window.location;
  return pathname.startsWith("/v/") || pathname.startsWith("/portal/g/") || (pathname.startsWith("/portal") && new URLSearchParams(search).has("rt"));
}
