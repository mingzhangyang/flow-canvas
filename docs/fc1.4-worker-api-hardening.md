# FC1.4 — Worker API hardening

Baseline `ae1f092` includes FC1.3. This change does not deploy the Worker or alter D1 schema.

## Risk review

| Priority | Previous exposure | Control |
| --- | --- | --- |
| High | Anonymous writes read arbitrary JSON before checking size. Source and config could bypass browser publication rules. | Check origin, media type and length, apply native limits, bound the stream and validate again on detail reads. |
| High | Repeated requests could consume D1 reads and writes without throttling. | Separate read and publish budgets, bounded parameters and projections. |
| Medium | Partial tag matches, wildcard searches, unstable ties and false next pages. | Bound literal matching, exact JSON values, secondary ID order and one lookahead row. |
| Medium | Exceptions, corrupt records and message-based uniqueness handling. | Redacted failures, read validation and conflict-targeted inserts. |

## Trust boundary

The editor retains FC1.2 draft and share isolation. The browser and Worker use
`isPublicConfig` and the same DOM-free FC1.3 source policy. A publication must
have exactly four config fields. Theme is default, neutral, dark, forest or
base. Security level must be strict, htmlLabels a boolean, and fontFamily a
canonical name or comma-separated list accepted by the existing 160-unit
font policy. The browser can normalize old local settings before publication.
The server rejects noncanonical input. It never loads Mermaid or a DOM.

The source gate rejects embedded directives, arbitrary YAML, raw active
markup, extended node metadata and resource syntax covered by FC1.3.
It checks title re-encoding size and stores the original text. Matching
unfinished Markdown images restarts at the next opener to avoid quadratic
rescans. This policy does not prove syntactic validity or guarantee successful
rendering. Strict initialization, static SVG checks, inert preview, PNG
rerender validation and production CSP remain required.

## API contract

- GET /api/health is a liveness check without a D1 query.
- POST /api/diagrams requires the exact Origin, same-origin Fetch Metadata
  when supplied, and application/json with optional UTF-8 charset. No
  Content-Encoding is accepted. The declared and actual byte ceilings are
  192 KiB. Reject invalid UTF-8, invalid JSON, non-object roots and unknown
  fields. Require code (nonblank, up to 50,000 UTF-16 units) and config.
  Optional title (120, default Untitled Diagram), description (500, default
  empty) and tags (10 strings, each 1–24 after trimming and lowercasing,
  also capped before normalization) reject type errors and excessive lengths.
  Tags are deduplicated. Success returns 201 with id and shareUrl.
- GET /api/diagrams/:id accepts 6–64 ASCII letters, digits, underscores or
  hyphens. Public records only. Invalid config, source or metadata makes a
  detail unavailable (404). No automatic data repair or deletion.
- GET /api/gallery accepts one each of q (100), tag (24), page (1–1000)
  and limit (1–60, default 24). Decimal integers only. Maximum offset 10,000.
  hasMore requires an extra matching row and an accessible next page.
- Errors use a JSON object such as `{"status":400,"error":"Invalid page"}`.
  400 covers malformed input, 403 origin checks, 404 missing or withheld
  resources, 405 wrong method with Allow, 413 byte overflow, 415 unsupported
  media, 429 throttling with Retry-After 60, 500 unexpected faults and
  503 unavailable bindings or exhausted insert retries. JSON uses no-store,
  nosniff and same-origin resource policy. Non-API requests use ASSETS.
  Application error logs contain fixed events and optional operation/status.
  Avoid capturing request bodies or identity in external logging.

## Rate limits and release prerequisites

Use [Cloudflare native rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
with a compatible Wrangler (tested with 4.173.1). Confirm account support,
distinct unused namespace IDs 14001 and 14002 and equivalent bindings for
each deployed environment. Publishing permits 10 attempts per 60 seconds
after header checks. Gallery and detail share 120 reads per 60 seconds.
A missing or failed binding fails closed (503). The key is the edge-provided
CF-Connecting-IP, with a shared unknown bucket if absent. No identity is
stored in D1. Trust only a Cloudflare-controlled ingress. Do not substitute
client-supplied forwarding headers. Origin checks address browser requests,
not scripts capable of setting their own headers.

Limits are approximate per Cloudflare location. Shared networks may be
throttled together and distributed clients can exceed these budgets.
Measure 429s, dependency errors and D1 rows read before changing thresholds.
Check edge logging retention and evaluate additional edge rules if needed.

## D1 and operating limits

All user values are bound. New IDs use 20 hexadecimal characters from a
random UUID. The primary key arbitrates collisions. Only a zero-change
ON CONFLICT(id) DO NOTHING result retries, with four total attempts.
The existing visibility and updated_at index supports the primary order.
ID descending resolves ties. No new migration is needed. Offset pagination
can shift during concurrent writes. Substring search uses instr and SQLite
lower (ASCII case folding) so %, backslash and underscore remain literal.
Exact normalized tags use json_each guarded against invalid JSON.

List responses project 280 characters of code as text and omit config.
Malformed tag JSON is excluded. Invalid summaries can shorten a page.
A metadata-only listing may show an unavailable legacy diagram because
detail checks inspect full source and config. Audit affected rows before
rollout. Search can still scan public rows. The title index cannot accelerate
arbitrary substring search. Track read cost before adopting FTS, a tag table
or cursor pagination.

## Local acceptance

Use a disposable directory and a fresh local Worker for each integration run.
The script writes fixtures and consumes the local publish budget. Run the
last command in a second terminal after Wrangler is ready.

```sh
npm ci
npm run lint
node --import tsx --test tests/unit/*.test.ts
npm run build:check
npm run test:e2e
state=$(mktemp -d)
npx wrangler@4.173.1 d1 migrations apply flow-canvas --local --persist-to "$state"
npx wrangler@4.173.1 dev --local --ip 127.0.0.1 --port 8787 --persist-to "$state"
node tests/integration/worker.mjs
```

### Results on 2026-12-15

- Node 24.24, offline npm ci, TypeScript and 23/23 unit tests passed. Mock
  bindings cover ID collisions, dependency errors and denied requests.
  Stream fixtures cover missing and misleading lengths and split UTF-8.
- Production build passed at 170.79 KiB gzip against 220 KiB. Vite still
  reports large lazy chunks. Git diff whitespace check passed.
- Chromium 158 Playwright passed 43/43 in the final uninterrupted run,
  including mobile viewport, draft recovery, local library, SVG/PNG and
  strict rendering. Browser feedback cases intercept 429, 503 and network
  failure. An earlier run caught a share error message regression, fixed
  by scoping service copy to publishing. Another run timed out during
  navigation on the font test. Production preview security passed 7/7
  applicable cases with one dev-only module test skipped.
- Wrangler local workerd and D1 with migration 0001 passed direct API
  validation, 413, unsafe input rejection with an empty gallery, publication,
  detail, exact tags, literal wildcard search, pagination and native 429
  with Retry-After. A real browser on the built Worker app published,
  loaded Gallery and restored a permalink edit. Separate disposable D1
  checks confirmed 503 on missing table for all three operations, 404
  for hidden or malformed records and safe tag queries on corrupt JSON.
- Temporary external tooling supplied Chromium and Wrangler. A local launcher
  supplied loopback interface metadata because OS interface enumeration was
  unavailable. No runtime dependency or production configuration workaround
  was added. Remote D1, deployed bindings, multi-location behavior, physical
  mobile devices, WebKit, Firefox and production-scale load remain unverified.
