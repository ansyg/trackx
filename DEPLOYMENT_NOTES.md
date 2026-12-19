# TrackerX Enterprise deployment notes
- Live: https://trackx-kappa.vercel.app (Vercel project `trackx`, team anselms-projects-965ae7e5)
- Database: Neon `trackx-db` via Vercel Marketplace (DATABASE_URL set)
- Maps: NEXT_PUBLIC_GOOGLE_MAPS_KEY set in Vercel (restrict to Maps JavaScript API + site referrers)
- Pairing links expire after 15 min: use "Replace pairing link" in the dashboard to issue a new one
