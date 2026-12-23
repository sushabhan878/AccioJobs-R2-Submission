# Krikbuzz Live

[Open the live demo](https://krikbuzz-live-pearl.vercel.app/matches/demo) · [API readiness](https://krikbuzz-api-yh8o.onrender.com/api/ready) · [OpenAPI](https://krikbuzz-api-yh8o.onrender.com/api/openapi.json) · [Verification runs](https://github.com/sushabhan878/AccioJobs-R2-Submission/actions/workflows/ci.yml)

Krikbuzz Live simulates a fictional T20 match. Watch each delivery, ask cricket questions, predict the next over and follow the leaderboard. The free backend can take about a minute to wake up after an idle period. Leave the page open while it connects.

## Try the demo

1. Watch the **Live** score and open **Scorecard** to check the batting and bowling figures. No account is needed.
2. Open **Ask Krikbuzz**. Try “Who is the top scorer?”, “How does a free hit work?” and “Who captained India in the 1983 Cricket World Cup?” The assistant labels match data, built-in explanations and AI answers separately. It declines unrelated questions and unsupported predictions.
3. To try **Predict**, create a test account and choose a run range before the next over starts. Confirm the pick and watch the result after six legal deliveries. Sign in again after a refresh.
4. **Chat** requires sign-in and moderation. Messages that pass moderation are public. Use test data and avoid personal information.

General cricket questions use OpenRouter's free router. AI answers can be inaccurate. Questions are handled individually even though the conversation remains visible until cleared or reloaded. Free provider capacity is shared across questions, chat moderation and optional wicket commentary. If inference is unavailable, the score and built-in explanations still work and unmoderated messages stay unpublished.

[Deployment guide for Vercel, Render, Neon and OpenRouter](docs/deployment.md). This configuration supersedes the original local-model and same-origin hosting assumptions in the PRD. The free tier uses factual commentary by default and keeps the fictional T20 simulation.

## Run locally

Use Node 24 and pnpm 11.9.0. On Windows, use pnpm.cmd if PowerShell blocks the script shim.

```sh
npm install --global pnpm@11.9.0
pnpm install --frozen-lockfile

pnpm local
```

Keep that terminal running. Once PostgreSQL accepts connections, use a second terminal in the project directory.

```sh
pnpm migrate
pnpm dev
```

Open [the match](http://localhost:5174/matches/demo). The home route also displays the demo. Sign up with a test address, a 2–40 character display name and a 12–128 character password. Sign in again after reload. To promote an existing test account locally, run `pnpm admin fan@example.com`. No public role selection is available.

The local command starts an embedded PostgreSQL 17 server on loopback port 55432 with development credentials. For an existing database, skip that command and set DATABASE_URL for migrations, API, worker and tests. Keep the server running during development. Stop processes with Ctrl+C. The worker continues generating events and using CPU while running. The .pgdata folder is ignored by Git. Keep real database files outside synchronized folders. This workspace is under OneDrive, so use an external PostgreSQL data directory for durable use.

For Neon development, copy .env.example to .env, set DATABASE_URL to the **direct** connection string and skip pnpm local. The API, worker and migrations read the root .env. Leave OPENROUTER_API_KEY empty for development without external calls. Keep a separate local test database for pnpm integration and pnpm offline. These two tests use the shell environment or local defaults.

## Architecture

| Module | Ownership |
| --- | --- |
| apps/web | React, TanStack Query for auxiliary reads, one score reducer, IndexedDB snapshot, Workbox shell |
| apps/api | Fastify HTTP routes, authentication, room reconciliation, ordered WebSocket replay |
| apps/worker | Independent simulation, relay, retention and leased inference loops |
| packages/cricket | Pure seeded delivery transitions, buckets and points |
| packages/contracts | Shared player IDs, state, events and public response types |
| packages/db | Versioned SQL, locking, repeatable reads and notification adapters |
| packages/ai | Server-side OpenRouter adapter, bounded output choices, question routing and factual templates |
| infra | Local database, admin CLI and Caddy routing |

PostgreSQL owns the match clock. Both picks and deliveries lock the same row. A tick rechecks database time, stores the next RNG state, appends a delivery and persists standings, inference work and outbox records in one transaction. No catch-up balls are fabricated after downtime. The relay uses row locks with SKIP LOCKED and transactional NOTIFY. Redis adds a second notification path when configured. Gateways deduplicate IDs and reconcile active room cursors from PostgreSQL every 250 ms. Replay reads ascending batches with a high-water pointer. A client gap triggers reconnection at the last accepted sequence.

```mermaid
erDiagram
  users ||--o{ sessions : owns
  users ||--o{ predictions : makes
  users ||--o{ standings : earns
  users ||--o{ chat : posts
  matches ||--o{ innings : contains
  innings ||--o{ balls : records
  innings ||--o{ predictions : accepts
  balls ||--o| ai_jobs : queues
  balls ||--o| commentary : annotates
```

The permanent ID is demo. GET /api/matches returns a matches array inside an object. Game and innings IDs increase across restarts. Prediction overs start at 1. A wide locks the current over. Incomplete overs are void, while six legal balls settle an over even on the final delivery. Standings reset each game. Admin simulate advances only when due. Player numbers index the fictional roster. Current scorecards are reconstructed from bounded innings history. Previous results are retained on terminal events.

## Protocol

Inspect [OpenAPI routes and request schemas](http://localhost:5174/api/openapi.json) and [readiness](http://localhost:5174/api/ready). Start with GET /api/matches/demo, then use its lastSeq for the socket.

```js
const {lastSeq} = await (await fetch('/api/matches/demo')).json()
const socket = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + lastSeq)
socket.onmessage = ({data}) => console.log(JSON.parse(data))
```

Only ball frames advance seq. A ready frame carries throughSeq. Commentary uses ballSeq and revision. Chat, leaderboard and innings_end frames signal auxiliary updates. GET /api/matches/demo/balls?since=0 streams the whole history as one JSON object. Avoid fetching everything for normal startup.

## Verification

**Public test on 23 December 2026** · [Raw timing and sequence report](docs/load-1798040582483.json) · [Tested revision](https://github.com/sushabhan878/AccioJobs-R2-Submission/commit/1b7ecdc64a6ca939740782d7a331b8a7dfc94cb2)

All 50 WebSocket clients stayed connected for ten minutes on the public Render endpoint. Each received deliveries 1962–2202 in order, matching all 241 HTTP history entries with no gaps or duplicates. Of 12,050 receptions, 32 arrived during initial replay and 12,018 were timed after readiness.

| Median | p95 | p99 | Maximum | At least 1 s | Longest server delivery gap |
| --- | --- | --- | --- | --- | --- |
| 480 ms | 538 ms | 618 ms | 843 ms | 0 | 2,650 ms |

This was a single Windows client machine using the Asia/Kolkata time zone. The runner subtracts each database timestamp from client receipt time. During the run, a 286 ms round trip put the database clock approximately 319 ms behind the client midpoint. The table uses the raw, unadjusted values. These measurements include clock skew and do not establish global latency. The run included individual assistant requests and browser visits. Sustained concurrent chat and AI traffic remain untested.

```sh
pnpm lint
pnpm check
pnpm test
pnpm simulate
pnpm integration
pnpm exec playwright install chromium
pnpm build
pnpm offline
pnpm browser
pnpm model
pnpm load
```

Integration creates and drops its own unique schema and starts an isolated API. Offline runs a production preview and API on ports 4173, 3983 and 3984 with the configured database. Browser uses the running dev server. The optional model test expects a populated innings and an OpenRouter key, and consumes free requests. Load defaults to 50 clients for 600 seconds. Set BASE_URL to the HTTP(S) origin, SECONDS to override duration, and REGION and CLOCK to document external measurements. Raw runs go to docs. The runner measures receipt from occurredAt using the client clock. Measure clock offset independently before drawing conclusions across machines.

[Three-minute local run](docs/load-1797928829428.json) on the development machine recorded 71 balls across 50 sockets, 3,550 receptions, p50 6 ms, p95 15 ms, p99 and max 56 ms, and 2,562 ms maximum gap. Sequences matched HTTP history. This sample predates the optional Redis adapter. It used plain localhost WS with local commentary, without sustained chat traffic. Chromium was tested at 320, 390, 768 and 1440 px, including an offline reload and return online. Other browsers, assistive technology and real phones remain unverified.

## Release status

This is a single-match evaluation deployment. See [operations](docs/operations.md) and the [project acceptance matrix](Krikbuzz-Live-PRD.md). The live feed displays the latest 30 deliveries. Exact match queries support a limited set of English patterns. Failed commentary jobs retain factual descriptions. The free deployment has no high availability guarantee. Full AI quality and throughput tests, failure injection, backup drills, screen-reader testing, ARM64 and multi-gateway validation remain outstanding. Highlight summaries, voice, push and the final standings link are pending.
