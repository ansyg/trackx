# TrackX Android app — scope

**Goal:** a paired phone keeps reporting its location while the browser is closed, with the person's consent and a visible notification, so managers see Inside / Outside / Stale accurately through a shift.

**Why:** the web page is suspended by the phone when closed or in the background. Only a native foreground service can keep reporting.

## Recommendation
Small native Kotlin app (not a web wrapper): one screen, one foreground service. Fewer moving parts and no third-party plugin licensing. A Capacitor wrapper with a background-geolocation plugin is the faster alternative, but gives less control over battery behaviour.

## In scope (v1)
1. **Pair:** open the existing invitation link (Android App Link) or paste the code. Calls the existing `pair` action and stores the device credential in Android Keystore-backed storage.
2. **Consent screen:** plain statement of what the manager sees, before any permission prompt.
3. **Foreground service** using Fused Location (high accuracy, ~20 s while moving, relaxed when stationary). Persistent notification: "TrackX is sharing your location" with a **Stop** action.
4. **Report** to the existing `report` action. Queue positions while offline and send when back online (server already accepts fixes up to 60 s old, so extend to a batch endpoint for older ones).
5. **Resilience:** restart after reboot (only if sharing was on), stop cleanly on HTTP 403 (device revoked or deactivated), prompt to exempt the app from battery optimisation, guide for Tecno/Infinix/Xiaomi/Samsung background limits.
6. **Stop / end shift:** user can stop sharing in the app. The "close sharing after logging" feature planned for later plugs in here.

## IMEI verification (managed phones)
On company-owned phones enrolled as device owner (Android Enterprise / QR provisioning), the app can read the real IMEI and send it with each report. The server compares its fingerprint with the registered asset, so **Find by IMEI** becomes verified instead of trusted at enrolment. Ordinary personal phones cannot expose IMEI to apps (Android 10+). See `IMEI_TRACKING_OPTIONS.md`.

## Server changes
- `assetlinks.json` for App Links.
- Optional batch report endpoint and a `config` response (reporting interval) so intervals can change without a new app.
- Optional fields: battery level, app version (helps explain Stale devices).
- Existing rate limit (30 requests/min per device) is already enough.

## Out of scope for v1
iOS (stricter background rules, separate project), history/trails (privacy and retention decisions first), in-app manager features.

## Permissions and policy
Fine location, background location, foreground service (location), notifications. Google Play requires a background-location declaration, a prominent in-app disclosure, a privacy policy and a demo video. For the pilot, distribute a signed APK directly or through Play internal testing, and do the full Play review before wider rollout.

## Rough effort
Pairing + service + notification: about 1 week. Offline queue, reboot/battery hardening, device testing on 3–4 common handsets: about 1 week. Play Store submission material and review: about 1 week, mostly waiting.

## Decisions needed
1. Native Kotlin or Capacitor?
2. Pilot distribution: direct APK, Play internal testing, or public Play listing?
3. Reporting interval and battery trade-off (suggest 30 s moving / 2 min still).
4. Who owns the Google Play developer account (one-time US$25 fee)?
5. Which phones will the pilot staff actually use?
