# Hexnode MDM connection

TrackerX reads enrolled phones from Hexnode (API v1) and matches them to registered devices **by IMEI**.

## Set up
1. Hexnode portal: Admin > API, create an API key.
2. Vercel env (Production): `HEXNODE_PORTAL` (portal name, before `.hexnodemdm.com`) and `HEXNODE_API_KEY` (mark sensitive). EU cloud: also `HEXNODE_DOMAIN=hexnodemdm.eu`. Portals shaped like `billsoft.uem.hexnode.com`: `HEXNODE_PORTAL=billsoft` and `HEXNODE_DOMAIN=uem.hexnode.com`.
3. Redeploy. A sync button appears in the top bar; the console also syncs on sign-in and every 5 minutes while open.

## How it works
- Lists devices, reads each phone's `device.imei_1/imei_2`, then its newest entry from `/devices/{id}/locations/` (picked by `reported_time`; the docs do not state ordering).
- A phone whose IMEI is registered in TrackerX gets its position updated and shows "via MDM". Unregistered phones are ignored; deactivated devices are not updated. A newer location from the device's own sharing page still wins.
- Read-only: nothing is written to Hexnode. Sync is rate limited and recorded in the activity log.

## Limits to verify on a live portal
- Hexnode only reports IMEI for phones where the OS allows it (supervised/corporate-owned); personal iPhones return none.
- Location freshness depends on Hexnode's location-tracking interval for each phone, and iPhones give on-demand fixes only.
- The docs list no rate limits and show a sample location payload with no accuracy; both were handled defensively but have not been exercised against a real portal.
