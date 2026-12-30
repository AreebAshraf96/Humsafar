# Driver and passenger verification

The regression scenario creates three drivers and five passengers in an isolated PGlite PostgreSQL database, applies the actual Supabase migrations, and runs the real route-search, request, preview and approval handlers. External authentication and roads use controlled adapters. No cloud users, personal documents, real bookings or notifications are created.

Run the repeatable integration test:

```powershell
node scripts/test-driver-passenger.mjs
```

It also runs in `npm test`. It checks:

- Three driver routes are ordered by extra kilometres; reverse journeys are excluded.
- A zero-detour driver accepts an off-route passenger only through confirmed on-route meeting points within the walking limit.
- Four passenger accounts can each request one seat in the same four-seat car. Approval previews grow from two to eight ordered pickup/drop-off stops.
- Driver directions receive the confirmed stops, cancelled bookings remove their stops, and other passengers cannot access the driver's private itinerary.
- A full car disappears from search, a fifth request fails, capacity cannot fall below confirmed bookings, and cancellation reopens a seat.
- Fares and actual agreed meeting pins survive the entire request/approval flow.

Additional browser validation exercised the actual local app in a driver session and four independent passenger sessions, with desktop/mobile viewports. It published the four-seat ride through the offer wizard, checked the top result and consent, accepted all four requests through the driver screen, and verified all eight stops reached directions. The browser used the same isolated PostgreSQL/API scenario; login and road services were test adapters.

Separate small live Mapbox checks succeeded for Karachi driving and walking. One complete live on-route match returned zero extra driving metres, with a roughly 103 m pickup walk. These samples validate connectivity and one real route, not every street's accessibility or navigation accuracy.

## Fixes

The normal driver directions previously omitted accepted passenger stops even though approval previews included them. The driver's Trip screen now loads a private confirmed itinerary, displays pickup/drop-off order and numbered map pins, and passes all remaining waypoints to directions. Route changes invalidate the old directions; failed itinerary loading is visible and retryable. Direction requests permit up to 23 intermediate points, enough for eight passengers plus the supported driver stops/route anchors.

Passenger directions use their agreed drop-off, rather than the driver's final destination. Publishing preserves the driver dashboard when the page is refreshed.

## Scope

Distance priority applies to checked search candidates; load all pages to compare them. Search estimates each request against the driver's chosen route; combined passenger stops are rechecked before approval. Seats are reserved for the whole journey and trip progress is still shared by the whole car, with no per-passenger boarding/completion state. Live directions omit stops behind the last routed GPS position; they do not record proof that a passenger was collected. No database migration is required for these changes.
