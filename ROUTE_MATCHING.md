# Distance-first route matching

A driver publishes A → C and chooses the road route they intend to take. A passenger B → D can find that ride partway along the selected path. Extra road kilometres determine priority; travel minutes are arrival/scheduling information, not the detour budget or a ranking feature. Fare remains entirely user-selected.

## How it works

1. Drivers confirm start, destination and optional planned stops. **Preview road routes** displays the provider’s suggested path and available alternatives. The selected path is shown on the map before continuing. Drivers choose a total extra-driving allowance of **0–25 km**, default **3 km**.
2. Server-generated route-choice IDs are tied to the confirmed endpoints/stops. Publishing resolves the choice on the server, derives up to three route-preserving waypoints, recalculates at the departure time and checks the selected corridor in both directions. Client-supplied geometry/costs are not accepted as the authoritative route.
3. A kilometre grid finds paths near both passenger endpoints. An ordered polyline check follows the grid filter, so curved paths and intermediate B → D journeys work; a reverse D → B journey is excluded. Geometry without saved plans follows a conservative legacy fallback.
4. Road routing checks the passenger’s exact stops. If on-route meetings are enabled, the engine also projects pickup/drop-off onto the chosen path and checks real walking routes to those points. It enforces the passenger’s walking limit at **each end**, default **500 m**, and enough estimated time to walk to pickup plus a one-minute buffer. An inaccessible or unavailable walking route never becomes a fabricated straight-line walk.
5. Ranking uses one-metre distance tiers: **extra road distance**, then **total passenger access distance**, then **pickup distance along the route**. A slower zero-extra-km fit can outrank a faster ride requiring a detour. Departure time remains an eligibility/window filter. Traffic can affect the provider’s suggested roads and ETAs, but minutes do not score the matches.
6. Suggested on-route meeting points are clearly shown, including dashed walking paths. Passengers must explicitly confirm they can reach them. The request carries the actual agreed meeting pins, original requested journey and walking limit. The server rechecks road/walking costs and replaces untrusted estimates. Only the actual meeting pins and a compact cost summary persist; original passenger search locations and walking geometry are excluded from matching metadata.
7. Drivers see pending requests ordered by kilometre cost and can preview **all accepted stops plus the proposed request**. Approval rechecks the combined road-distance allowance. Existing row locks, capacity limits, current-version checks, authentication and private meeting-point access remain in force. Seat capacity is reserved for the whole trip; seats are not automatically recycled after intermediate drop-offs.

Tracking directions retain the selected route’s remaining waypoints rather than silently discarding them. Private link enrichment exposes the driver’s route plan, not other passengers’ requests or contact details.

## Practical scope

Search checks three driver candidates per batch to bound routing work. Results are ranked across **checked** batches; loading another page may reveal a better fit. This is not a claim of globally optimal city-wide dispatch across unchecked candidates. The grid is an application-level filter over returned database listings, not a persistent database geospatial index for millions of users. Walking currently tries the nearest ordered on-route projection pair; it does not exhaustively search every possible street corner. Meeting pins and times remain estimates requiring human confirmation.

The selected corridor is preserved with a bounded set of waypoints and a geometric coverage check. If a provider can no longer reproduce the chosen corridor, the app asks for a new route preview instead of quietly replacing it. It does not guarantee that a driver physically follows the suggested roads or record their driven history. Existing pickup-date and whole-ride capacity semantics remain unchanged.

## Providers and privacy

The no-key defaults use OSRM/FOSSGIS for driving and walking and OpenFreeMap for display. They do not provide live traffic. Public FOSSGIS permits at most one request per second and no heavy use; all driving/walking calls share the existing bounded quota, caches and timeouts. Larger use requires a self-hosted or licensed service and suitable shared infrastructure.

With a server-only `MAPBOX_ROUTING_TOKEN`, road matching uses `driving-traffic` and access routes use `walking`. Alternatives depend on the provider and may not exist. Account quotas/pricing apply. `ROAD_ROUTING_URL` and optional `WALK_ROUTING_URL` support compatible self-hosted endpoints. Never expose server tokens as `NEXT_PUBLIC_` variables. Coordinates are sent to the routing provider to calculate the requested paths.

References: [Mapbox Directions API](https://docs.mapbox.com/api/navigation/directions/), [OSRM alternatives](https://project-osrm.org/docs/v26.6.1/http.html), [FOSSGIS usage and privacy](https://routing.openstreetmap.de/about.html).

## ML honesty and future training

The working matcher is **distance-priority-v2**: a spatial/geometric matching engine, not a claim to have trained Uber’s or Careem’s proprietary model. No real labelled outcomes were supplied and the committed optional logistic model remains `trained:false`. Its features and export/training scripts now use kilometres only: `detourKm`, `pickupAccessKm`, `dropoffAccessKm`, `pickupAlongRouteKm`. An optional reviewed model may only break distance ties; it cannot overrule distance tiers, constraints or fares.

`matchingPolicy: distance-v2` identifies current summaries. The admin-only `scripts/export-route-training.sql` excludes legacy minute-based records, coordinates, names, contact details, messages and prices. The trainer still requires at least 60 labelled outcomes, at least 12 ride groups, grouped holdout validation and performance better than a constant baseline. Synthetic test fixtures validate the trainer only and are never installed as a production model.

## Compatibility and checks

The existing route-plan JSON stores the kilometre allowance, selected route ID and preserving waypoints. No additional database migration is required beyond the already-applied route-matching migration. The legacy `max_detour_minutes` column remains for compatibility and is not used as the distance policy. Existing listings without a kilometre value use a documented 3 km default.

Tests cover kilometre priority over time, curves/direction/grid filters, driver/passenger caps, walking distances and deadlines, walking failure, explicit confirmation, route choice integrity, untrusted estimate replacement, combined stops, metadata privacy, provider adapters and existing auth/booking/tracking regressions. Real provider accuracy, walking accessibility and production capacity are not established by synthetic tests. The public sample mall pin returned `NoSegment` under the strict walking radius; the app correctly does not invent a walking route for that case.
