# BillSoft TrackerX Enterprise
Single-company pilot. Next.js App Router, PostgreSQL, Google Maps JavaScript API.
See the [IMEI and location guide](docs/IMEI.md) for enrollment, recovery, troubleshooting and API details.

## Setup
1. Use Node 24 and npm ci. Connect a dedicated private PostgreSQL database using DATABASE_URL or POSTGRES_URL. The first manager sign-in creates fleet_devices automatically. The database role needs CREATE permission on the current schema and access to this table. Use schema.sql for manual provisioning. Use a TLS-enabled pooled URL.
2. Copy .env.example to .env.local. Generate AUTH_SECRET with openssl rand -hex 32. Set SMTP_PASSWORD so reset and invitation emails can be sent. Set SMTP_FROM to your sender address. If DEFAULT_ADMIN_EMAIL is set, that manager is created on first start with no password: use Forgot password on the sign-in page to receive a link and choose one. The Google key is optional. Without it TrackerX Enterprise uses Leaflet and OpenStreetMap tiles for the pilot. For high traffic use a dedicated tile provider or Google Maps. To use Google, enable Maps JavaScript API on a billed Google Cloud project. Restrict the browser key to that API and your exact deployed site and local development origin.
3. Run npm run dev and open http://localhost:3000. For Vercel import the source from a private repository, choose Next.js, set the database URL, AUTH_SECRET and optional NEXT_PUBLIC_GOOGLE_MAPS_KEY in project settings before building and deploy. Use HTTPS. Keep secrets out of Git. Use a separate test database for preview builds.
4. Sign in with your email and password. Managers can invite teammates, and activate or deactivate any device or account, from the dashboard. Register each device with its own label, international phone, optional separate WhatsApp number, decimal zone center and radius (10–500000 m). Use the same WhatsApp number for linked computers. Transfer each invitation privately to the intended device. If it expires, select the device and choose Replace pairing link. This invalidates the previous credential and clears the last position. Use one enrollment per browser profile and one reporting tab.
5. On the device open the invitation, start sharing and grant location permission. Keep the tab visible. Return to /?device to restart sharing. Stop clears the current position when connected. Closing the tab leaves the last location stored. Remove device to revoke and erase. Use Edit device and zone to change a zone. Click the map while the form is open to fill in coordinates.
6. Search and select a result to zoom. Green indicates inside, red outside, amber uncertainty across a boundary, grey dots show last known positions. Blue pins mark saved locations. Select a device to see straight-line distance and separate Google Maps links. Circles indicate assigned zones. The device requests fixes about every 20 seconds and the manager polls every 10 seconds. Stale after 90 seconds. Check device clocks.

## Validation and limits
npm test runs zone tests. To include the integration test run TEST_URL=http://localhost:3000 TEST_COOKIE="tx=<session cookie>" npm test against a running isolated test instance. It inserts and deletes a synthetic record.

No WhatsApp access, session discovery, account verification or usage enforcement. A browser can suspend reporting or submit inaccurate or fabricated fixes. Use managed device controls for enforcement. Each manager uses an individual account. Before staff rollout establish notice, authorization and retention rules, add individual manager accounts with MFA, audit access, limit requests and automate expiry of old fixes. The selected map provider receives map requests. No location history is implemented. Do not use as a standalone disciplinary tool.

## Enterprise asset registry

Register or edit a device to add an optional unique asset number, hardware details, assignment, branch, ownership and up to two IMEIs. Use the main search to find text or an IMEI ending. Open **Find by IMEI** for a full 15-digit lookup. Leave an existing slot blank to preserve it, type a replacement, or explicitly remove it. Each IMEI can belong to only one slot across the registry.

The API validates the check digit and stores a keyed fingerprint plus the last four digits. Validation cannot prove ownership or verify that the paired browser is on the declared hardware. A full lookup is limited to signed-in managers and logged without the full identifier. Changing AUTH_SECRET invalidates existing IMEI lookups and requires re-entry of identifiers. Preserve the secret across deployments. No new environment variables are required. Existing devices are retained when the API applies the additive schema on startup.

Lost, Stolen and Recovered are internal inventory labels. They do not lock the handset, change location sharing or notify carriers. Only recent reports count as live. Older reports are labelled last known. Search and location access are shared among managers of this single-company deployment.

## Check location on the manager's browser

Choose **Show my location** and grant location access. The purple marker is a one-time reading from this browser. The preview expires after 90 seconds. Use Refresh my location to get a new reading or Hide to clear it. The preview does not update any device or zone. Map providers receive requests for the displayed area.

For ongoing device reports, open the private invitation on the phone that should report. Use Pair this browser only when that phone is the device you just registered. In a previously paired browser open /?device and press Allow and start sharing. Keep the page visible and verify that Shared at appears. Check that the browser and site have location permission. If the dashboard shows a stale report, check the reporting phone's connection and refresh its location.
