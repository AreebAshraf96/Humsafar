# Driver and live tracking redesign

## Review locally

- Driver dashboard and ride management: http://localhost:5173/preview/driver
- Passenger tracking: http://localhost:5173/preview/tracking
- Existing passenger booking preview: http://localhost:5173/preview

The previews use explicitly labelled sample people, a fixed public OSRM road route, and local-only actions. They do not create rides, send messages or publish tracking links. The sample car can be moved by a button; sample arrival is calculated from the sample departure, not live GPS.

In the actual signed-in app, use **Drive** for your driver dashboard, **Offer a ride** for the route/departure/car flow, and open a ride to manage passengers and its lifecycle. **My trips** includes driving and riding. Approved passengers see the same map-based trip screen with passenger controls. Chat notification links open the Chat tab.

## Changes

- Driver dashboard: upcoming/active trips, confirmed seats, completed trips, next departure and past-trip filters. Counts use returned records; no invented earnings, ratings or online demand.
- Three-step offer flow: confirmed route and optional stops, departure/seats/fare/detour allowance, then vehicle details. Existing verified-driver checks and backend validation remain enforced.
- Map-based trip workspace with mobile sheet: passenger requests, fares, route previews, capacity, pickup/arrival/start/finish controls, chat and private sharing. Completion/cancellation use keyboard-accessible confirmation dialogs. Chat drafts survive switching tabs.
- Road estimates load automatically and refresh every 30 seconds while a fresh, accurate position is shared. The marker uses reported GPS, not invented movement. Arrival estimates pause for GPS older than 45 seconds, accuracy worse than 200 metres, stale route results or routing errors. Pickup/destination and planned/live results have distinct identities, preventing old requests from attaching to a new trip stage.
- Upcoming turns use the latest route calculation. Road estimates do not include live traffic, all other passenger detours or a recorded driving history. Planned and estimated arrivals are labelled separately. This is browser-based guidance, not a native navigation service; location can pause when the browser is backgrounded or the device locks.
- GPS writes are serialized. Stopping waits for an outstanding position write before sending the stop, so a delayed response cannot restore sharing. Finishing stops the watcher; terminal trip states clear the shared position.
- Existing private-link authorization is checked before route enrichment. A server-only, hashed-token lookup adds only route endpoints and scheduling/instruction fields. It rechecks expiry and the started state, never adds passenger/contact data, and fails closed on lookup errors. With no server key, legacy position-only tracking still works. No database migration is needed.

## Validation

The full Node suite includes new live-trip and shared-link tests alongside existing authorization, lifecycle, route-matching and verification regressions. Browser tests at 1440px and 390px cover dashboard/request management, lifecycle actions, turns, offer inputs and confirmation dialogs. Actual app pages are tested against isolated mocked APIs for GPS permission/watch behavior, an in-flight GPS/stop race, private sharing, offer payloads, chat links, automatic route refresh, stale GPS/ETA suppression, passenger restrictions, expired-link privacy and the existing booking flow. TypeScript, ESLint, production build and browser-secret scan are also checked.

The configured Supabase relation/server permissions were verified using a zero-record query. Real user trips, documents and contacts were not opened for this work. These functional tests do not establish production load capacity or native-app background tracking reliability.
