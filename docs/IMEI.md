# BillSoft Device Tracking | IMEI and location guide

**BillSoft · Operations and engineering · 19 December 2026**

An International Mobile Equipment Identity (IMEI) identifies mobile equipment. BillSoft uses the number to retrieve a registered company asset. A location comes from a separate browser reading. An exact IMEI match can therefore be correct even when the map has no current position.

## 1. Choose the right action

| Your question | Action | What you get |
|---|---|---|
| Where am I right now? | [Dashboard](https://trackx-kappa.vercel.app/) → **Show my location** | One purple marker from this browser. It does not update a fleet record. |
| Which asset has this IMEI? | **Find by IMEI** → enter all 15 digits → **Find** | The matching registered device, with masked identifiers. |
| Where is that device now? | Open its card and check the report time, accuracy and status | A fresh position only if the paired device sent one. |
| How far is it from the assigned office? | Select the device → **Both** | Straight-line distance between the saved pin and the current or last known report. |
| How do I resume sending a location? | On the enrolled phone open [Device sharing](https://trackx-kappa.vercel.app/?device) in the paired browser and select **Allow and start sharing** | A successful upload displays **Shared at** and the accuracy. |
| Is a handset reported stolen to a carrier? | Contact the carrier or use an authorized device status service | BillSoft recovery labels are internal records only. |

**Dar es Salaam to Dodoma example.** A manager registers a phone at the Dar office and flies to Dodoma. The blue pin stays in Dar because it represents the assigned office. The manager can see a purple marker in Dodoma by selecting **Show my location** on the phone. The registered phone moves on the fleet map only after its paired browser reports from Dodoma. If the phone stayed in Dar, the two locations should differ. Editing the office coordinates to follow a traveller would invalidate the distance check.

## 2. Enroll a company phone

1. Confirm the company asset number, assignment and permitted zone. Tell the user who can view their position, how to stop sharing and the applicable retention period.
2. Read the IMEI from the phone's device information screen or an approved inventory record. Check the asset tag and serial number against the physical phone. Keep the original identifier in your approved inventory if you will need it for carrier support.
3. Sign in and choose **Register device**. Enter the name and international phone number including country code. WhatsApp may be different. Leaving it blank uses the phone number.
4. Enter the asset number, serial number, manufacturer, model, operating system, ownership, assigned employee and branch as available. Use one record per enrolled device. Asset numbers must be unique regardless of case.
5. Enter IMEI 1 and, if the phone lists another, IMEI 2. Both fields are optional. Preserve leading zeroes. A SIM card number, phone number, EID or serial number is a different identifier. Leave the slots blank for equipment without an IMEI.
6. Set the permitted zone centre using the map or decimal latitude and longitude. Select **Use my current location** in the form only if you are at the intended centre. Enter a radius of 10 to 500,000 metres.
7. Choose **Create pairing link**. Send the private link only to the intended operator. It expires after 15 minutes and can be redeemed once. **Pair this browser** is appropriate only if this browser is on the phone you registered.
8. On the phone, open the invitation in the regular browser you plan to use. Select **Allow and start sharing**, grant location permission, enable precise location if available, and wait for **Shared at**. Keep the page visible.
9. Verify the asset tag, phone, IMEI endings, report time, accuracy and approximate position in the dashboard. Confirm that the correct record updated before handing the phone over.

**Pairing boundary.** Each browser profile stores one reporting credential. Pairing another phone record in that profile replaces the saved credential. The service trusts the browser that redeems the link. It cannot read or verify the physical IMEI through the browser. A paired laptop reports the laptop's location even if the record contains a phone IMEI. Never publish an invitation, session cookie or reporting credential.

## 3. Search, correct and reassign

| Task | Procedure |
|---|---|
| Exact lookup | Expand **Find by IMEI** and enter either full IMEI. Spaces and hyphens are accepted. The result selects the device and resets status filters. Use **Clear** to return to the list. |
| Partial lookup | Use the general search for the last four digits, asset tag, name, serial, phone, employee or branch. Several records may match. Verify additional fields. |
| Correct a slot | Choose **Edit**, enter the replacement identifier and save. A blank field preserves a stored identifier. |
| Remove a slot | Check **Remove IMEI 1** or **Remove IMEI 2** and leave its input blank. Confirm the ending before saving. |
| Exchange slots | Enter both complete identifiers in their new positions in one edit. Duplicate checks apply to the final pair. |
| Change SIM or phone number | Verify the physical device. Edit the contact details without changing a verified IMEI just because the SIM changed. |
| Assign a replacement phone | Prefer a separate record for a new physical asset. Close the former assignment and enroll the replacement on its own browser. |

A successful checksum verifies the digit pattern only. It cannot establish ownership, authenticity, active service or a physical location. Searching an unregistered IMEI does not contact a mobile network.

## 4. Understand the map

| Indicator | Interpretation |
|---|---|
| Blue pin and zone circle | Registered centre and permitted radius. Available before pairing. |
| Purple marker | Manager's one-time browser preview. Refresh, centre or hide it. It expires after 90 seconds. The map provider receives requests for the displayed area. |
| Green / Inside | The entire reported accuracy circle fits inside the permitted radius. |
| Red / Outside | The entire accuracy circle falls outside the radius. |
| Amber / Uncertain | The accuracy circle overlaps the boundary. Request another reading. |
| Grey / Stale | The last fix is over 90 seconds old or has an invalid time. Treat it as historical. |
| Unpaired / Paused / Inactive | Awaiting enrollment, paired without a stored fix, or administratively disabled, respectively. |

Select a card or pin. **Saved pin** centres the office. **Current** or **Last known** centres the report. **Both** fits both points in view. **View on Maps** opens the corresponding coordinate in Google Maps. The connector is a direct line, not a travelled route. The displayed distance is from the zone centre, not the nearest boundary. A 300 m distance with a 200 m radius and ±150 m accuracy is uncertain.

A visible sharing page requests a fresh reading approximately every 20 seconds after the preceding attempt. The dashboard polls approximately every 10 seconds. Permission prompts, positioning time, connectivity and browser suspension can extend this delay. **Refresh my location** refreshes the manager preview. **Refresh location now** on the sharing page requests a device update. Neither an IMEI search nor a dashboard reload remotely activates another phone.

## 5. Diagnose a missing location

| Symptom | Check and action |
|---|---|
| Only the saved pin appears | Check pairing and the last report time. Open the device page on the reporting phone. |
| Browser is not paired | Use the same browser, profile and site used for enrollment. A messaging app's embedded browser may have separate storage. If the credential is lost, issue a replacement invitation. |
| Permission blocked | Allow location at both operating system and browser site level. Use HTTPS. Retry after granting permission. |
| Position unavailable or timeout | Verify location services, move closer to open sky and retry. Check the accuracy estimate. |
| Offline or server timeout | Restore connectivity. Keep the sharing tab visible. Check for an acknowledged report after reconnecting. |
| Shared at appears but the wrong city is displayed | Compare the phone coordinates and timestamp to the selected card. Check that the link was redeemed on the intended phone. Select **Current** rather than **Saved pin**. |
| Stale after a flight or screen lock | Reopen the sharing page, restart if necessary and request a fresh fix. Browser background operation is unreliable. |
| Old position rejected | Enable automatic time on both devices. Obtain a new fix. The server rejects readings 60 seconds or more from server time and older out-of-order reports. |
| IMEI already registered | Search both slots across existing assets. Verify ownership before correcting the conflicting record. A failed edit rolls back the transaction. |
| Map tiles unavailable | Check connectivity and map configuration. Check report coordinates and time independently of the basemap. |

For support, collect the asset tag, browser and OS versions, last successful time, reported accuracy, status and exact error. Redact identifiers, invitation links, credentials and precise coordinates from shared screenshots.

## 6. Lost or stolen devices

1. Verify the asset using the registry and an independent company record. Set **Recovery status** to **Lost** or **Stolen**. Use the recovery filter to review the case.
2. Record the timestamp and accuracy of any available fix in the approved incident record. A stale reading cannot establish where the phone is now. Follow company procedures for incident response and access revocation.
3. Contact the carrier or the existing enterprise device management administrator through approved channels. A recovery label does not trigger network blocking, remote locking, wiping or additional tracking.
4. Consider the effects below before changing device access. On recovery, verify the physical asset and operator, renew the pairing if needed and set **Recovered**. Return to **Normal** after review.

| Action | Effect on reporting and stored position |
|---|---|
| Stop sharing | Stops the local loop. A successful stop request clears the stored fix. If offline, the previous report may remain. |
| Deactivate device | Prevents new reports and clears the stored position. Reactivation does not restore that position. |
| Replace pairing link | Invalidates the previous credential, clears the fix and requires fresh enrollment. |
| Remove device | Deletes the device and associated IMEI slots. Separate audit entries may remain. |

## 7. Technical reference

The Next.js application uses PostgreSQL. Existing records do not require an IMEI. The API applies additive schema changes at startup. Keep the database role and backup policy under review.

| Component | Responsibility |
|---|---|
| [Asset validation](../lib/assets.mjs) | Removes spaces and hyphens, requires 15 digits, rejects repeated identical digits and checks the Luhn checksum. |
| [API](../app/api/route.js) | Authorizes manager and device requests, fingerprints IMEIs, applies updates and stores the latest fix. |
| [Dashboard](../app/page.jsx) and [Leaflet map](../app/OpenMap.jsx) | Separate manager preview, saved pins and reports. Google Maps is used when configured. |
| [Zone logic](../app/zone.mjs) | Calculates great-circle distance, accuracy-aware status and map framing. |
| [Tests](../test.mjs) | Covers asset validation, enrollment, search, masking, updates, stale positions and preview isolation. |

### Storage and authorization

- **fleet_devices.asset** contains optional inventory metadata. **fleet_imei** stores device ID, slot 1 or 2, a unique HMAC-SHA256 fingerprint and a four-digit suffix. The device and slot form the primary key. A device deletion cascades to both slots.
- The server receives full digits during submission and lookup. The IMEI columns retain only the fingerprint and suffix. Never put full digits in labels, notes, URLs, analytics or request logs. The masked display cannot recover the original number.
- The server uses the existing AUTH_SECRET with an IMEI-specific prefix. Secret rotation changes the fingerprints. Plan controlled re-entry and reconciliation of all slots. Until that is done, old lookups and duplicate detection against earlier fingerprints may fail. Keep backups and the approved inventory separate.
- The current deployment shares one registry across signed-in managers. All managers can manage assets. Separate company boundaries and fine-grained roles would require additional work.
- BillSoft stores the latest fix rather than a movement history. The default fix retention threshold is 24 hours, configurable via FIX_RETENTION_HOURS. Audit cleanup uses 90 days. Cleanup runs during eligible manager requests, so these thresholds do not guarantee deletion at an exact time.

### API contract

Use JSON POST requests to the same-origin `/api` endpoint. Manager actions require an authenticated session. Use a test environment and synthetic identifiers for integration work.

| Action | Inputs and result |
|---|---|
| add / edit | Device fields plus optional assetTag, serial, maker, model, platform, ownership, employee, branch, recovery, imei1 and imei2. Editing requires id. Send clear1 or clear2 as the string `on` to remove a slot. |
| lookup | Supply imei as a string. A valid lookup returns an object with id set to the matching UUID or null. The audit target is the matching ID or a no-match label. |
| list | Returns device metadata, suffix1, suffix2, zone centre, latest coordinates, accuracy and timestamp. No complete IMEI or pairing credential is returned. |
| pair | Redeems the single-use invitation key for a reporting credential. |
| report | Requires the device credential, latitude and longitude in lat and lng, accuracy in metres and time in Unix milliseconds. IMEI is never accepted as a reporting credential. |
| stop | Uses the paired credential to clear the last position. |

### Verification before rollout

Run `npm test` for local checks. For integration tests provide TEST_URL and TEST_COOKIE to the test process using a disposable database and an isolated manager account. The integration suite creates and deletes synthetic assets. Never point it at production.

1. Register a dual-SIM asset. Confirm both exact searches return the same device and the list exposes only endings.
2. Try a duplicate slot on another asset. Verify rejection and preservation of the original assignment.
3. Deny and then allow dashboard location. Confirm that the purple marker never overwrites the blue pin or device fix.
4. Pair a separate phone and confirm its first report. Compare both Maps links and the displayed distance.
5. Disconnect the phone, wait for stale status and reconnect. Confirm a fresh timestamp before trusting the map.
6. Repeat on the actual target phones over mobile data and Wi-Fi. Record browser and OS versions, accuracy and time to first successful report.

## 8. Future enterprise options and references

A native reporting agent could improve continuity with explicit permission, visible controls and appropriate platform approvals. Managed lost-device recovery is a separate integration. Neither capability is implemented in this web release.

- [MDN browser geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition) explains secure contexts, site permissions and positioning options.
- [GSMA Device Check](https://devicecheck.gsma.com/rtlapp/faqs) explains lost and stolen status checks.
- [Android identifier restrictions](https://developer.android.com/about/versions/10/privacy/changes) explain why an ordinary app cannot assume access to a handset IMEI.
- [Android Enterprise Lost Mode](https://developers.google.com/android/management/lost-mode) and [Apple Managed Lost Mode](https://support.apple.com/guide/security/secc46f3562c/web) describe recovery for eligible managed devices.
