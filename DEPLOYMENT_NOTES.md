# TrackX deployment notes
- Live: https://trackx-kappa.vercel.app (Vercel project `trackx`, team anselms-projects-965ae7e5)
- Database: Neon `trackx-db` via Vercel Marketplace (DATABASE_URL set)
- Manager key: stored in `.admin-key` (git-ignored) and as ADMIN_KEY in Vercel
- Maps: NEXT_PUBLIC_GOOGLE_MAPS_KEY set in Vercel (restrict to Maps JavaScript API + site referrers)
- Registered device: Nipher Hardware, +255785141235, zone lat -6.865278 / lng 39.208639, radius 200 m
- Pairing links expire after 15 min: use "Replace pairing link" in the dashboard to issue a new one
