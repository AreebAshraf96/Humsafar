# App performance and security changes

This change is app code and local tests only. No Redis instance, hosting, load balancer, backup schedule, external tracing account or deployment was provisioned or modified. Database accounts/passwords and Supabase Auth were not migrated.

## Active app improvements

- Location search keeps its 600 ms debounce, cancels superseded requests and requires confirmed pins. Route searches remain explicit because they are expensive; they do not automatically fire on every keystroke.
- Ride browsing returns at most 20 rides by default (maximum 50) with `nextOffset`, and the UI loads more pages. Chat already uses stable cursor pagination; administrator review is paged; route matching checks bounded candidate batches. The current legacy ride RPC still materializes the day's candidates before app-level pagination: this change bounds API responses, not database scanning for a city-scale fleet.
- Administrator document previews now use one batch signed-URL request for all documents in a page, replacing two requests per application. Role checks happen before signing, paths are removed from responses, and documents remain private. Chat profile names and receipts remain batched rather than fetched per message.
- Gallery and camera photos convert to WebP in the browser at quality 0.94, bounded to 2400 pixels on the longest side. Conversion stays on the user's device, strips image metadata and closes image buffers. Unsupported browsers keep an accepted original format. Invalid/oversized images are rejected; unreadable images do not silently submit. Submitting waits until photo processing completes.
- Photo previews use lazy loading and asynchronous decoding, with reserved aspect ratios and fixed review image slots. Map frames keep their existing fixed geometry. Ride/detail skeletons replace blank loading areas. Empty states distinguish unsearched dates from no matching routes and explain when more candidates remain.
- Narrow-screen navigation, forms, dialogs, ride cards and search controls adapt down to phone widths. Short opacity/transform transitions avoid animating layout dimensions; reduced-motion preferences disable motion.
- Chat sends optimistically, displays Sending/Not sent, and allows retry using the same UUID. The server inserts that UUID with conflict-ignore and only returns a replay when sender/ride/body match. Retry cannot create another message or send another notification; conflicting payload reuse returns 409. Failed optimistic messages remain visible with a retry action. Driver approvals and document decisions continue to wait for server confirmation.
- Browser API calls have deadlines. Central upstream adapters add bounded calls and circuit breakers; mutations are never automatically retried. Supabase auth, RPC/chat/verification, geocoding and road routing have separate circuit scopes.
- All major app APIs have request IDs, structured JSON request logs, Server-Timing headers and per-token rate limits. Five upstream failures open a circuit for 30 seconds; a limited recovery probe closes it after success. Shared Redis scripts provide atomic counters, circuit recovery gates and a single routing-provider quota across replicas.
- API logs and optional tracing include fixed route labels, methods, status, timing and generated trace/span IDs. They omit URL queries, request bodies, headers, names, coordinates, passwords and tokens. Optional OpenTelemetry-compatible OTLP/HTTP request spans export in the background; this is not full automatic SDK instrumentation of all dependencies.
- A five-minute latency window reports per-route p95, counts and 5xx counts. `/api/ops/metrics` is disabled unless an operations token is configured; `/api/health` is a shallow liveness check and reveals no configuration or credentials.
- Brotli variants are generated for worthwhile JS/CSS/SVG/JSON build assets. The app Worker negotiates Brotli for `/assets/*` and `/_next/static/*`, serves matching MIME types, preserves uncompressed fallback, skips range requests and adds Vary: Accept-Encoding. The app Worker adds security headers to its page/API and negotiated asset responses; TLS responses gain HSTS. Native WebSocket upgrade responses are preserved.
- Existing server-side administrative/driver/passenger permissions, Supabase RLS, same-origin checks, bounded payloads, UUID/number validation and parameterized RPCs remain enforced. Actual service-role, model and Mapbox secrets stay on the server and the browser-output scanner now also checks Redis, tracing and operations tokens. Supabase anonymous and Firebase browser configuration are intentionally public identifiers protected by RLS/service permissions.

## Optional code paths needing configuration

Redis REST support works with the Upstash-compatible HTTPS interface:

```
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
HUMSAFAR_REPLICA_MODE=single
```

Without Redis, bounded process-local caches and request protection are used for the local/single-instance app. Only provider results are cached; sessions, role decisions, licence photos and authenticated page responses are not cached. Provider caches expire after 2 minutes (routes) or 15 minutes (places). Key material is SHA-256 digested so cache key names do not expose search text, meeting coordinates or bearer tokens. Redis values still include routing results and must be kept server-private.

For multiple replicas set `HUMSAFAR_REPLICA_MODE=distributed` and configure Redis. Request protection and routing quotas fail closed if the shared backend is missing/unavailable. This prepares shared state; it does not deploy more servers or a load balancer. Multiple replicas with single-instance mode are not a safe public-routing deployment.

Optional monitoring settings:

```
OTEL_EXPORTER_OTLP_ENDPOINT=https://your-collector-base-url
OTEL_EXPORTER_OTLP_TOKEN=
HUMSAFAR_OPS_TOKEN=your-long-random-operations-token
```

The app appends `/v1/traces` to the collector base URL. Read metrics using `Authorization: Bearer <operations token>`; the token is not a query parameter. Redis makes the five-minute latency window shared; otherwise metrics describe the current process only, bounded to the latest 1000 samples per route within that window. The app calculates p95 but does not create dashboards, alerts or an external monitoring account.

## Deliberately not changed

Supabase manages existing passwords with bcrypt. Adding an app-side Argon2id hash would change what Supabase receives and break existing login/reset flows, so no parallel password store or Argon2id migration was introduced. Auth still uses the established Supabase browser session flow; an HttpOnly-cookie/BFF migration was not implemented, and security headers are not a substitute for one.

Durable job queues, automatic backups, deployment rollback automation, real server replicas and load balancing require deployment/database infrastructure. They were not provisioned or claimed as completed. Heavy verification still runs in the existing separate model service, with its existing concurrency protection. Chat idempotency is implemented; general exactly-once mutation processing across all APIs is not claimed.

## Validation

- `npm test` includes dedicated platform integrations for Redis wire commands/caching, atomic quotas, distributed failure, circuit opening/recovery, timeouts, sanitized logs, OTLP payloads, p95 and Brotli negotiation.
- API performance tests cover bounded ride pages, one batch signing all document URLs, admin authorization and chat replay/conflict handling.
- WebP tests check output MIME, dimensions, invalid input and bitmap cleanup. Existing authentication, role, privacy, verification and route matching suites remain required.
- `npm run typecheck`, `npm run lint`, `npm run build` and `node --env-file=.env.local scripts/check-client-secrets.mjs` verify code and browser bundles.
- Browser smoke tests use synthetic data and isolated mocked app accounts; no existing user's documents or bookings are used.
- The supplied Mapbox token was checked against public Karachi road points. Its accepted traffic-aware route response confirmed the millisecond-free `depart_at` fix. No token was printed or committed.

Sources checked: https://upstash.com/docs/redis/features/restapi , https://supabase.com/docs/reference/javascript/file-buckets-createsignedurls , https://supabase.com/docs/guides/auth/password-security .

Browser validation passed for route search/approval, optimistic chat failure/retry with a stable message ID, actual WebP preview MIME, lazy image attributes and no horizontal overflow at 390 px. A search-popup/modal focus conflict found during testing was fixed by keeping the popup closed while its pin confirmation dialog is active.

Final built-server validation passed: Brotli responses decoded exactly once to the original asset; identity fallback, Vary/security headers, health and protected metrics were checked over local HTTP. Precompressed responses explicitly use the Worker manual-encoding mode to prevent double compression. Test preview processes were stopped afterwards so Windows does not retain a lock on the build output.
