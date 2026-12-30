# Booking redesign and automatic photo checks

## Review locally

With the app running, open http://localhost:5173/preview and press **Try a sample journey**. This explicitly labelled preview uses sample drivers and a fixed public OSRM road geometry, makes no bookings and does not depend on account setup. Search, select a ride, offer a fare, send a request and preview driver acceptance. The actual `/` booking page uses real route search and booking APIs.

The new journey uses a full map, one focused pickup/destination panel, simple ride choices, fare review and clear request/acceptance states. Mobile uses a map above a sheet with persistent trips/account navigation. No invented live cars, ratings or guaranteed arrival times are displayed. Scheduled carpools and driver acceptance remain the actual service behavior.

## Verification

The OCR reader now handles more expiry labels/date formats, separate label/value boxes, regional date order, contrast and image orientation. Complete name, expiry, number, image-quality and face checks can approve automatically through the trusted app server. Unclear/failed checks request a specific correction; outages allow retry with saved photos. Earlier human decisions and newer submissions remain protected. Photo checks do not authenticate government records or perform liveness detection. See DRIVER_VERIFICATION_MODEL.md for policy and limitations.

## Validation

- Full Node test suite, TypeScript, ESLint and production build.
- 51 Python verification tests, including real OCR on a synthetic document and face-service tests.
- Browser checks at 1440px and 390px: sample journey, fare entry, pending/approved states and horizontal overflow.
- Actual mobile booking page with isolated mocked APIs: map-pin confirmation, route search, exact stop/fare submission, status refresh and trips navigation.
- Verification UI with isolated mocked APIs: retry after outage, correct name using saved photos and automatic approval display.
- API regressions: complete checks save approved status and expiry; human review history and concurrent decisions remain protected.

These are functional checks, not a measurement of accuracy on representative Pakistani licences or evidence of production capacity. Real documents were not opened for this work. Both the web app and the private OCR/face service need deployment for a public release; local model addresses do not work from hosted functions.
