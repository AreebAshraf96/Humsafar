# Route-based ride matching

A driver listing A → C can now match a passenger B → D partway along its road route. Search uses confirmed meeting pins, route geometry and pickup-before-drop-off order, then checks provider travel times for the inserted passenger stops. It no longer requires A≈B and C≈D. Legacy listings with free-text intermediate stops remain browsable but need confirmed stops before automatic route matching; their route is never guessed from stop names. Drivers choose a 0–60 minute **total** detour allowance (default 10 minutes), up to four confirmed intermediate stops, their price and seat count. Passengers choose their pins, optional pickup window, route corridor, detour limit and fare offer. The platform does not set or charge a fare.

## Search and booking

1. Publish a verified driver's listing, confirming A, C and any intermediate stops in travel order. A baseline road route is calculated before publishing and a small coarse geometry stored on the listing.
2. In Find rides, confirm passenger B and D and optional pickup times in Pakistan time. Search checks three candidate listings per batch to limit public routing usage. **Check more candidate routes** continues through the remaining listings; returned matches are ranked across checked batches. Listings are eligible only while scheduled, future-dated, not your own and with available seats.
3. Both B and D must be inside the chosen corridor around the road geometry and occur in the right order. Road routing calculates A → B → D → C, preserving the driver's intermediate stops. Additional seconds/metres compare the inserted route with the baseline from the same provider/traffic mode. Both parties' detour caps and the passenger pickup window are enforced. A pickup estimate is the driver's departure plus time to B, not the departure time at A.
4. Request a seat and enter your price. The server recalculates the match; client-supplied estimates are overwritten. Private B/D coordinates, price offer and a small cost summary are saved on the booking. Only the passenger and driver can read those meeting points.
5. The driver can preview **all approved passenger stops plus this pending request**, including scheduled stops, before approval. The server recalculates again at approval and enforces the total detour budget. Version checks under the existing ride row lock reject stale quotes if another booking, cancellation, capacity or status change occurred while routing was in flight. Existing capacity checks still reserve a full seat for the whole ride: this implementation intentionally does not reuse seats after intermediate drop-offs.

Search estimates include the candidate passenger and driver stops. They do not promise a final pooled itinerary before driver approval; approved passengers can add time. The driver preview combines all stops in forward route order. This is a bounded corridor insertion planner, not an exhaustive city-wide dispatch optimizer or a claim of Uber/Careem's proprietary algorithm. All future dated matching currently searches the driver's selected departure date; cross-midnight rides from the previous day are not searched automatically. Estimates exclude loading/waiting time and cannot guarantee closures or actual arrival times.

## Traffic and provider setup

The existing free mode needs no new key: OpenFreeMap renders the basemap and OSRM/FOSSGIS supplies driving times. It has no live congestion feed. UI results explicitly say **live traffic unavailable**. Router requests are authenticated through the app, cached for two minutes, coalesced, bounded and rate-limited together with the existing directions API.

Optional server-only setting:

```
MAPBOX_ROUTING_TOKEN=your_token
```

Add this to ignored `.env.local` in the active checkout and restart the app. Do not put it in a `NEXT_PUBLIC_` variable or commit it. When configured, routing uses Mapbox's `driving-traffic` profile and the planned departure time for both baseline and insertion costs. Mapbox lists Pakistan in its traffic coverage; actual coverage, current/historical traffic and road conditions vary. No token was supplied during implementation, so only mocked Mapbox responses were tested. No claim is made that live Karachi traffic has been verified. Mapbox account terms, attribution and request charges/quotas apply; it is not an unlimited free feed.

- Coverage: https://docs.mapbox.com/help/dive-deeper/directions/
- API and waypoint limits: https://docs.mapbox.com/api/navigation/directions/
- Free pilot routing usage/privacy: https://routing.openstreetmap.de/about.html

Run only a single process with the public routing endpoint. Significant volume or multiple replicas require a self-hosted/licensed routing service and shared request quotas. `ROAD_ROUTING_URL` selects a compatible OSRM server. Public services are not a fleet-scale service guarantee. Endpoint coordinates are sent to the routing provider for matches, publishing and route previews; meeting points should be public locations.

## ML training

The live initial ranking is **route-cost-v1**, not a trained model. Hard geographic, direction, time, detour and capacity rules are enforced independently of ML. `lib/route-ranker.ts` supports a four-feature, regularized logistic ranker predicting **driver acceptance**. It adjusts ranking only slightly and never changes a fare or bypasses a constraint. The committed model explicitly has `trained:false`; no fake training data or invented performance is included.

New requests record the cost features needed for learning. Once enough real approved and declined requests exist, an authorized database administrator can export anonymized labelled features with `scripts/export-route-training.sql`. No names, IDs, coordinates, messages or prices appear in that export. Save the returned rows as JSON, then run:

```
node scripts/train-route-ranker.mjs work/labelled-outcomes.json work/candidate-model.json
```

The trainer requires at least 60 labelled observations, at least 12 distinct ride groups, both outcome classes in training and test sets, and keeps each ride wholly in one side of a chronological group split. It standardizes from training data only, trains logistic regression with L2 regularization and refuses to export a model unless held-out log loss beats a constant-rate baseline. Review sampling quality, data consent, metrics and ranking behaviour before copying a successful candidate over `lib/route-ranking-model.json` and rebuilding. These minimum checks are not evidence of production accuracy, fairness or transferability. Neither acceptance outcomes nor a model replace driver consent and explicit fare agreement.

## Installation and tests

Apply `supabase/migrations/202611170004_route_matching.sql` before deploying the new app. It adds backward-compatible columns and updates the existing transactional RPC; existing accounts, bookings, prices, verification and chat remain intact. This migration was applied to the linked Humsafar project and its column presence, version guard and revoked direct booking access were verified.

`npm test` includes route geometry/direction/curves, actual intermediate B–D matching, detour caps, pickup window, provider compatibility, request coalescing/cache, failure behaviour, traffic adapter, search pagination/auth/own-ride exclusion, combined passenger stops, private stop access, fares and stale approval rejection. Existing verification, carpool, capacity, security and demo suites remain included. TypeScript, ESLint and production build checks are required. An isolated headless Edge workflow exercised passenger search/offer and driver preview/approval with mocked app accounts and data. Real traffic provider validation remains pending a token.

A live, keyless OSRM check between public Karachi road points confirmed that intermediate B/D points on a 9,263.9 m driver route matched with 0 seconds added driving. This validates real provider connectivity and route inclusion, not traffic-aware accuracy. The ML trainer was separately checked using labelled unit-test fixtures; the test model was deleted and never installed.
