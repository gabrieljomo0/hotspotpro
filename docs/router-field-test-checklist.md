# Router field test checklist

Run this on a spare router of each model you plan to sell (for example hAP ax², hEX, RB951, hAP ax S),
once as **New Router** and once as **Existing Router**. Tick each line; note the RouterOS version.

Model: ____________  RouterOS: ________  Setup type: New / Existing  Date: ________  Tester: ________

## 1. Setup
- [ ] Add Router → paste the command in WinBox Terminal → the progress reaches 100%.
- [ ] Router page shows **Online**, the right model, RouterOS version and the **real ports** (count matches the box).
- [ ] Router logins card lists `admin` (and `hotspotpro` is hidden); the **set admin password** reminder shows.
- [ ] Set the admin password from the reminder → after a check-in, WinBox asks for the new password.
- [ ] Logs tab fills with router log lines within a minute.

## 2. Customer flow
- [ ] Phone joins the Wi-Fi → **your own** login page opens by itself, not MikroTik's (Android and iPhone).
- [ ] Existing Router only: a phone on the hotspot it already had also gets your login page, and people already online stay online.
- [ ] Portal shows the right business name, colours, language and **currency**.
- [ ] Enter a printed voucher → online; the "You're connected" page shows package, time and data left.
- [ ] Buy a voucher online (where payments are set up) → voucher arrives and logs in.
- [ ] Let a short voucher run out → the phone is logged out and the login page comes back.
- [ ] Wrong / used / expired voucher → a clear message, no 404.

## 3. Ports and Wi-Fi
- [ ] Wi-Fi radios are on the hotspot (phones get the login page, not free internet).
- [ ] Open a port for 1 hour → a laptop on it gets internet without login; Close → login page again.
- [ ] Daily schedule on a port opens and closes at the set times.
- [ ] Pause Internet: hotspot bridge, LAN bridge and one port each stop internet; Resume brings it back.
- [ ] Use Cudy access points (or other AP MACs) → the AP stays online after a power cut; customers still see the login page.

## 4. Power cut and internet cut
- [ ] Unplug the router's **internet** for 10 minutes with a customer online:
  - [ ] customers can still enter a voucher on the offline login page;
  - [ ] the dashboard shows the router **Offline** after about 5 minutes and an **offline SMS/email** arrives;
  - [ ] plug back in → **Online** again and a **back online** message arrives.
- [ ] Unplug the router's **power** for 2 minutes → it comes back by itself, checks in, customers can log in again.
- [ ] After the power cut, the daily backup scheduler and the hotspot settings are still there.

## 5. Advanced and recovery
- [ ] Router settings → change DNS → Apply → the router shows the new DNS (WinBox → IP → DNS).
- [ ] Discard changes puts the form back.
- [ ] Reset to default configuration → the hotspot works again as after setup.
- [ ] Remote WinBox on → you can open the router from outside the site.
- [ ] Files on the router contain `hotspotpro-auto.backup` the day after setup.

## 6. Access points, Network Map and Virtual Gateway
- [ ] Any make of access point in Access Point mode behind the MikroTik → a phone on it gets the login page and shows under that access point on the Network Map.
- [ ] Unplug it → it turns red on the map; plug it in → green again.
- [ ] On the map a customer with a sold voucher shows **Paid**, one with a giveaway **Free**, one not signed in **No internet**.
- [ ] Open device page (remote access on) → the access point's own settings page opens from another network.
- [ ] Virtual Gateway with one real Cudy and no MikroTik (updated, Wireless Router mode, its own NAS ID):
  - [ ] the login page opens by itself on a phone; before a voucher there is no internet;
  - [ ] after a voucher the phone is online, the device turns green and the customer shows under it;
  - [ ] the voucher ends when its time or data runs out.

## Notes / problems found
____________________________________________________________________________
____________________________________________________________________________
