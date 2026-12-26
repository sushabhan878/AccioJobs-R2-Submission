# Architecture

This document explains how Krikbuzz Live works internally and why it is built that way. For setup and a product tour see the [README](README.md). For hosting see [deployment](docs/deployment.md), and for running it see [operations](docs/operations.md).

## Overview

Krikbuzz Live simulates one continuous fictional T20 match and streams every delivery to connected browsers. There are three running parts and one database:

```mermaid
flowchart LR
  subgraph Browser
    UI[React app] <--> IDB[(IndexedDB snapshot)]
  end
  UI -->|HTTPS: reads, picks, chat, ask| API[API gateway<br/>apps/api]
  API -->|WebSocket: ordered events| UI
  API <--> PG[(PostgreSQL)]
  W[Worker<br/>apps/worker] <--> PG
  PG -.->|NOTIFY events| API
  W -.->|optional pub/sub| R[(Redis)]
  R -.-> API
  API -->|questions, moderation| OR[OpenRouter]
  W -->|optional wicket commentary| OR
```

The API and worker never call each other. They communicate only through PostgreSQL, so either can restart without losing match state.

Three rules shape the rest of the design:

1. **PostgreSQL is the source of truth.** It owns match state, the clock, delivery order and points. Notifications are only hints that something changed.
2. **Every delivery has a sequence number (`seq`) with no gaps.** Clients and the gateway use it to detect missed or repeated events.
3. **The match does not depend on AI.** Scores, points and replay keep working when OpenRouter is unavailable.

## Code layout

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web) | React client. [live.ts](apps/web/live.ts) holds the connection logic and score reducer. |
| [apps/api](apps/api) | Fastify server. [index.ts](apps/api/index.ts) has match routes, [hub.ts](apps/api/hub.ts) the WebSocket room, [auth.ts](apps/api/auth.ts) accounts, and [social.ts](apps/api/social.ts) predictions, leaderboard, chat and Ask. |
| [apps/worker](apps/worker/index.ts) | Background loops: simulation, event relay, commentary and cleanup. |
| [packages/cricket](packages/cricket) | Pure match rules and seeded simulation, with no I/O. |
| [packages/contracts](packages/contracts) | Types, player names and helpers shared by client and server. |
| [packages/db](packages/db) | SQL migrations, transactions, `tick`, snapshots, and LISTEN and Redis adapters. |
| [packages/ai](packages/ai) | Question routing, built-in answers, moderation and the OpenRouter client. |
| [infra](infra) | Local database, admin command, Render supervisor and Caddy config. |

## Life of a delivery

```mermaid
sequenceDiagram
  participant W as Worker
  participant DB as PostgreSQL
  participant G as API gateway
  participant C as Browser
  W->>DB: tick(): lock match row, check due time
  W->>DB: commit ball, state, points and outbox row
  DB-->>W: NOTIFY wake
  W->>DB: relay: mark outbox row published
  DB-->>G: NOTIFY events (outbox id)
  G->>DB: read balls after the clients' cursor
  G->>C: ball frame with seq
  C->>C: apply only if seq = last + 1
```

**1. Simulate.** The worker calls `tick()` in [packages/db/index.ts](packages/db/index.ts) when a ball is due. It locks the `matches` row and compares the database clock with `next_due_at`. If a ball is due, `draw()` picks an outcome from the stored random state and `advance()` applies the rules. The next ball is due 2.5 seconds later.

One transaction saves the ball, new match state, random state, prediction results, standings and outbox events, so none of them can be saved without the others. After downtime, play resumes with a single ball. Missed balls are not invented.

**2. Relay.** Events are written to the `outbox` table in the same transaction as the change they describe. The worker publishes up to 64 at a time using `FOR UPDATE SKIP LOCKED`, sending just the outbox ID through `NOTIFY` and, if configured, Redis. It wakes on notification and also checks every 500 ms.

**3. Fan out.** The gateway ignores duplicate IDs. For a ball event, it reads the deliveries from PostgreSQL instead of trusting the message. It also checks for new balls every 250 ms, so a lost notification causes a short delay, not a missing ball.

**4. Render.** The browser applies the ball to its local state. No extra HTTP request is needed per delivery.

## Live connection and recovery

The client loads a snapshot from `GET /api/matches/demo`, then opens `/ws?matchId=demo&since=<lastSeq>`. The gateway replays anything newer, sends a `ready` frame, and switches that client to live events.

| Frame | Meaning | Client action |
| --- | --- | --- |
| `ball` | A delivery; the only frame that advances `seq` | Update score |
| `ready` | Replay finished (`throughSeq`) | Show Live, refresh other data |
| `commentary` | Improved text for a past ball | Replace the text if `revision` is newer |
| `chat`, `leaderboard` | Related data changed | Refetch it |
| `innings_end` | An innings finished | None; the ball frame's `inningsEnd` flag triggers the refresh |

| Problem | Recovery |
| --- | --- |
| Client sees a sequence gap | Reconnects from its last accepted ball |
| Connection goes silent | Client reconnects after 12 s without a ball (20 s while first connecting) |
| Repeated connection failures | Exponential backoff with jitter, up to 15 s, plus a fresh snapshot |
| Client disappears | Gateway pings every 20 s and drops clients that stop answering |
| Client reads too slowly | Gateway closes the socket at 1 MiB of buffered data; replay slows down at about 512 KB |
| Browser is offline | The last snapshot loads from IndexedDB; Workbox serves the app shell |

The WebSocket is one-way. The gateway closes any client that sends a message, and all writes go through HTTP.

## Data model

The [README](README.md#architecture) has the relationship diagram, and the schema is in [001.sql](packages/db/001.sql), [002.sql](packages/db/002.sql) and [003.sql](packages/db/003.sql).

| Tables | Purpose |
| --- | --- |
| `matches` | The single `demo` row: current state, random state, `last_seq` and next due time |
| `innings`, `balls` | Match history. A trigger rejects updates and deletes on `balls`. |
| `predictions`, `standings` | Picks, and points per game |
| `users`, `sessions`, `auth_attempts` | Accounts, hashed session tokens and login throttling |
| `chat`, `chat_attempts` | Approved messages and per-user limits |
| `ai_jobs`, `commentary`, `inference_attempts` | Commentary queue, its results and the shared AI budget |
| `outbox` | Events waiting to be published |
| `audit` | Admin simulate actions |

`matches.state` is JSON so the rules engine can load and save it whole. Snapshots use a read-only `REPEATABLE READ` transaction, so the score, scorecard and `lastSeq` always describe the same moment.

Migrations are numbered SQL files, applied in order in one transaction under an advisory lock. Add a new file to change the schema. Do not edit one that has already run.

## Features

### Predictions

A pick chooses a run range for the next over: `0-5`, `6-10` or `11+`. Placing a pick locks the same `matches` row as `tick()`, so a pick cannot slip in after its over starts. A primary key limits each user to one pick per over.

An exact range earns 10 points, an adjacent range 3, and anything else 0. Points are awarded in the transaction that ends the over. If the innings ends before the over is complete, the pick is void. Standings start again with each game.

### Chat

1. Check the session and message, then apply the limit of 5 messages per 10 seconds.
2. Run a local word filter, then AI moderation.
3. Save and broadcast the message only if it is allowed.

If moderation is unavailable, the message is **not posted** and the API returns 503. An `Idempotency-Key` header makes retries safe, backed by a unique database constraint.

### Ask Krikbuzz

[ask()](packages/ai/index.ts) tries the cheapest and most reliable source first:

1. **Built-in explanations** for common cricket rules.
2. **Match data** from PostgreSQL for recognised score and player questions.
3. **OpenRouter** for other questions. Obvious off-topic requests, predictions and attempts to override instructions are declined before this step.

The model never supplies live match figures. Its replies must match a JSON schema and are checked again locally, including for length and links.

### Commentary

The client writes factual text for each ball using the shared `describe()` function. With `AI_COMMENTARY=wickets` and an API key, wickets are also queued in `ai_jobs`. The worker leases a job for 30 seconds, and the model chooses between prepared templates. If that fails, factual text is stored instead.

### AI budget

All model calls share a limit of 20 per minute and 50 per 24 hours, counted in PostgreSQL so every process sees the same total. Commentary stops at 15 calls, which keeps the last 35 for questions and moderation. Only free models are accepted. A rejected key or rate limit pauses that process's calls for one minute.

## Security

- Passwords are hashed with Argon2id. Session tokens are random, expire after 24 hours and are stored only as SHA-256 hashes.
- The browser keeps its token in memory, so a reload signs the user out.
- Signup and login are limited per IP address and per account.
- Requests with an `Origin` header must match the configured `ORIGIN`, including WebSocket upgrades.
- Request bodies are limited to 4 KB, and JSON request bodies are checked against schemas.
- Admin access can only be granted from the command line with `pnpm admin`.
- Prometheus metrics listen on loopback only.
- Secrets stay on the server. Anything prefixed with `VITE_` is public.

## Deployment

| | Local | Free tier (current) | Self-hosted option |
| --- | --- | --- | --- |
| Web | Vite on 5174 | Vercel | Caddy |
| API and worker | Two processes | One Render service | Separate containers |
| Database | Embedded PostgreSQL | Neon | PostgreSQL container |
| Redis | Not needed | Not used | Optional, for two gateways |

On Render, [render.mjs](infra/render.mjs) runs migrations, then starts the API and worker as separate processes. If either exits, it stops the other so Render can restart both.

Use a **direct** Neon connection. Pooled URLs are rejected because transaction pooling breaks `LISTEN`.

`/api/health` reports that the API is running. `/api/ready` also checks that the simulation is on schedule.

## Trade-offs and limits

- **One match.** The ID `demo` is fixed in the SQL, routes and client. Supporting more matches means changing all three.
- **One simulation at a time.** The row lock makes extra workers safe, but they do not make the match faster.
- **Polling costs queries.** Checking every 250 ms gives reliable delivery but keeps the database busy while anyone is connected.
- **Some limits are per process.** IP rate limits, concurrent password hashing and concurrent AI calls are not shared between gateways.
- **History keeps growing.** Balls are never pruned, and a full day adds up to 34,560 rows.
- **The free tier can sleep.** The simulation stops with it, and the first visit afterwards is slow.
- **Not yet validated:** the Docker Compose setup and running multiple gateways.

## Where to make changes

| Change | Start here |
| --- | --- |
| Match rules or scoring | [packages/cricket/index.ts](packages/cricket/index.ts) |
| Outcome probabilities | [packages/cricket/simulation.ts](packages/cricket/simulation.ts), then run `pnpm simulate` |
| Ball or state fields | [packages/contracts/index.ts](packages/contracts/index.ts), `advance()` and the client reducer |
| A new live event | `publish()` in [packages/db/index.ts](packages/db/index.ts) and the message handler in [live.ts](apps/web/live.ts) |
| A new API route | [apps/api/index.ts](apps/api/index.ts) or [social.ts](apps/api/social.ts) |
| Built-in answers | [packages/ai/guide.ts](packages/ai/guide.ts) |
| Database schema | A new numbered file in [packages/db](packages/db) |

`pnpm lint`, `pnpm check` and `pnpm test` need no database. `pnpm integration` needs PostgreSQL. The [README](README.md#verification) lists the full set.
