# Finding a device by IMEI — what is and isn't possible

## The short answer
A web or mobile app **cannot locate an arbitrary phone from its IMEI alone**. The IMEI is an identifier, not a location source. Location comes from one of four places, and each needs a different kind of access:

| Source | Who can use it | Consent / authority needed | Works for |
|---|---|---|---|
| **Software on the phone** (BillSoft app / browser page) | The company that enrolled the phone | The user agrees; company policy | Company phones you can enrol |
| **Device management (MDM / Android Enterprise)** | Company IT on corporate-owned phones | Phone enrolled by the company; documented policy | Company phones, even with no user action after enrolment |
| **Mobile operator (cell-tower / network location)** | The operator, on request | Line owner's consent on a corporate account, or a court order / police request | Any SIM on that network, accuracy ~100 m–km |
| **Owner's account services** (Google Find Hub, Apple Find My, Samsung Find) | The account owner | Their sign-in | The owner's own lost phone |

Systems that claim "track any phone by IMEI" are in practice one of: an operator or law-enforcement platform with legal authority; an MDM for phones already enrolled; an IMEI **database lookup** (model, blacklist status, warranty) that does not give location; or a scam. Covert tracking of someone who has not agreed is illegal in most countries, including under Tanzania's personal data protection rules, and BillSoft will not be built to do it.

## Web dashboard vs data source
BillSoft can stay a pure web system. The website is only the screen; the location must come from a source that can see the phone: the operator's network, an MDM on the phone, or software on the phone. A browser page alone cannot read an IMEI or see a phone that is not running it. Routes 2 and 3 below are web-to-web integrations and need **no Android app**. The Android app (route 1) is only needed for GPS that continues after the browser is closed and for verifying the real IMEI without an MDM.

## What BillSoft does today
- Stores each company phone's IMEI(s) as a **registered asset** (fingerprint + last four digits).
- **Find by IMEI** returns that asset's record, its saved zone and its **latest report from the enrolled device** (current if fresh, "last known" if not), with distance from the assigned place.
- Limit: the web page cannot read the real IMEI, so the link between "this IMEI" and "this phone sending locations" is taken on trust at enrolment.

## Routes to a stronger "find by IMEI" (pick per business need)
1. **Managed Android agent (recommended next step).** On company-owned Android phones set up as device owner, the BillSoft app *can* read the real IMEI. It reports IMEI + location from a foreground service, even when no browser is open. Result: Find-by-IMEI is **verified**, tracking continues when the browser is closed, and staff see a persistent notification. Fits the Android app already scoped in `ANDROID_APP_SCOPE.md`.
2. **MDM integration** (Android Enterprise / Intune / Hexnode / Samsung Knox Manage). Use the MDM's device inventory (it knows IMEI and serial) and its location / lost-mode features; BillSoft shows the result on its map. Best if the company already runs, or will buy, an MDM.
3. **Operator partnership.** Ask the company's mobile operator (Vodacom, Airtel, Tigo, Halotel…) for a corporate fleet-location (LBS) API on the company's own lines, with each employee's written consent. Needs a commercial agreement; accuracy is coarser than GPS. BillSoft would call that API using the IMEI/line.
4. **Stolen or lost phones.** Use the owner's Find Hub / Find My, report to the operator and police (they can block the IMEI and request network location), and check status via GSMA Device Check. BillSoft's Lost/Stolen label is an internal record only.

## What to tell the company
"IMEI lookup in BillSoft finds the registered company device and its last reported location. To locate a phone that is not running our software, only the mobile operator or an MDM on that phone can do it, with consent or legal authority. We can add a managed Android agent (verified IMEI, background tracking) and, if you have an MDM or an operator API, integrate it."

## Decision needed
Which route: managed Android agent, MDM integration, operator API, or a combination? The answer determines the next build.
