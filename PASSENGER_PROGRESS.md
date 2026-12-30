# Individual pickup and drop-off

Confirmed passengers now have a journey state separate from booking approval:

`waiting` → `picked_up` → `dropped_off`

The driver opens their ride and chooses **Head to pickup**. The next-stop card and each confirmed passenger card offer **Mark picked up** / **Mark dropped off**, with a confirmation naming the passenger. The first pickup starts the shared trip. Each saved milestone removes its completed stop, refreshes the remaining map pins, and routes to the next passenger stop. After the last drop-off, directions continue to the driver's destination and **Finish trip** becomes available.

Pickup/drop-off timestamps come from the database. Only the ride's driver may update an approved passenger during an active journey. Drop-off cannot precede pickup; completed milestones cannot be reversed. A per-booking progress version prevents stale changes without conflicting with GPS updates. Repeating the same action safely preserves its timestamp. Ride locking serializes progress, cancellation and trip completion.

Passengers see their own current status. Drop-off ends their access to the driver's live position and revokes their personal trip-sharing links. A waiting passenger may cancel before collection, including while the car is collecting other passengers. Picked-up passengers cannot cancel their seat. Capacity remains reserved for the whole trip; seats are not resold after drop-off.

The route retains every uncompleted passenger stop even if GPS passes it. GPS is not evidence of pickup or drop-off. With no fresh location, the route starts at the last confirmed passenger stop; estimates are labelled accordingly. There is no automatic physical boarding detection or automatic completion.

GPS fixes recorded before the latest confirmed stop cannot rewind the route origin. Waiting passengers continue tracking their own pickup after other passengers board; an on-board passenger tracks their drop-off. A temporary GPS timeout/unavailable fix leaves the watcher active so it can recover, while permission denial still stops sharing.

## Database activation

Apply `supabase/migrations/202611170005_passenger_progress.sql` after the existing route-matching migration. It adds four booking fields and replaces `humsafar_api` in one transaction. Existing bookings start with waiting status and no recorded milestone times; the migration does not invent historical pickups/drop-offs or change existing ride stages. Old completed rides remain archived and cannot be changed.

The migration is active on the configured HumSafar Supabase project. The previous RPC matched the existing migration before the update. Post-deployment read-only checks confirmed all four columns, an exact match to the tested function body, authenticated execution enabled and anonymous execution blocked. No live passenger milestone was marked during development.

## Validation

- `node scripts/test-passenger-progress.mjs` runs real API handlers against an isolated migrated PostgreSQL database with four passengers. It checks authorization, stage/version guards, illegal transitions, retries/timestamps, all eight stops, GPS overshoot, route advancement, finish guards and tracking privacy.
- The full `npm test` suite includes this scenario and the previous four-passenger booking/capacity scenario.
- Browser validation exercised the driver controls and passenger view with isolated accounts, including cancelling confirmation, four pickups, four drop-offs, refresh persistence, changing road targets, marker removal, passenger permissions and trip completion. External login/road calls were test adapters; no live accounts or bookings were created.
- `node scripts/test-journey-routing.mjs` checks every post-stop target and origin, including pre-stop GPS fixes and individual passenger tracking. The optional `scripts/test-journey-browser.mjs` exercises publishing, all four bookings/fares/approvals, eight milestones, browser GPS loss/recovery and personal trip histories. It requires Playwright Core and a running local app; set `PLAYWRIGHT_PACKAGE_JSON` when that package is installed outside this checkout, and `JOURNEY_BROWSER_PATH` to override the Edge executable.
