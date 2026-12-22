# Deploy the free-tier demo

The browser downloads a static React application from Vercel, then connects straight to Render for HTTPS and WSS. Render starts a migration, the Fastify gateway and the simulator in one free web service. Neon stores delivery history, users, sessions, picks, chat and shared OpenRouter budget counters. This is one failure domain.

## Initial setup

1. In [Neon](https://console.neon.tech), create a PostgreSQL project near your Render region. Open Connect, turn **Connection pooling** off and copy the direct URI, including TLS options. The application enforces certificate verification for neon.tech. A hostname containing -pooler is rejected because [Neon transaction pooling](https://neon.com/docs/connect/connection-pooling) cannot preserve LISTEN sessions. Use a dedicated database. The initial connection needs permission to create tables and functions.
2. Connect the repository to Vercel and Render through your Git provider. Use the repository root for both. Set Node 24 on Vercel, leave the framework as Other and use vercel.json. Reserve a stable production hostname. You can first deploy the static application to learn its URL, then set the API origin and redeploy.
3. In Render choose New Blueprint and select render.yaml. Supply DATABASE_URL and ORIGIN. ORIGIN is the exact Vercel production URL, for example https://your-app.vercel.app with no trailing slash or path. Render supplies PORT. The start script runs migrations under an advisory lock before launching both processes. A failed process stops its sibling so Render can restart them together. No separate paid worker is required.
4. In Vercel set **VITE_API_ORIGIN** to the public Render HTTPS origin, such as https://your-service.onrender.com. Redeploy to bake the value into the static bundle. The client derives wss from https. Only this public value belongs in Vercel. A preview URL needs a separate matching backend origin. The gateway restricts preflight and socket upgrades to the configured browser origin.
5. When ready, add **OPENROUTER_API_KEY** in the Render service's Environment panel and redeploy. Never prefix this secret or the database URI with VITE_. Do not paste secrets into chat, logs or the repository. For local work, copy .env.example to .env. Restart the API and worker after edits.
6. Verify /api/health and /api/ready on Render and /matches/demo on Vercel. Watch the WebSocket upgrade and successive ball frames. Sign in, predict an over, reload and confirm the stream resumes. A readiness AI status of configured indicates local configuration and budget only. Check the actual provider with pnpm model against a development database after adding a key.

## OpenRouter budget and privacy

The selected model is [z-ai/glm-5.3:free](https://openrouter.ai/z-ai/glm-5.3:free). It advertises structured output support in the [model catalog](https://openrouter.ai/api/v1/models). To try automatic model selection set OPENROUTER_MODEL=openrouter/free. The [free router](https://openrouter.ai/openrouter/free) chooses a compatible free model per request. Outputs and availability can vary. The adapter permits only free routes and validates the selected option locally.

The standard [free model limits](https://openrouter.ai/collections/free-models/) are 20 requests per minute and 50 per day. Shared PostgreSQL counters cap this deployment over rolling windows, including failed calls. Separate projects using the same key can still exhaust the upstream quota. The default AI_COMMENTARY=off keeps per-delivery text deterministic. AI_COMMENTARY=wickets enables optional wording for wickets only and may exhaust a day's quota in a few games. Chat requires moderation and fails closed with HTTP 503 if no key, capacity or valid response is available. Ask can match recorded statistics without a key. Scores, results, points, timers and replay are independent of model calls.

With a key, message text and questions may be sent to OpenRouter and its selected provider. Avoid personal information. Review provider retention terms before opening chat to real users. No account email, token or database credentials are needed in model prompts.

## Trade-offs and operating limits

[Render Free](https://render.com/docs/free) can sleep after 15 minutes without inbound activity. The worker sleeps with the web service. On wake, the worker resumes the saved state with one due delivery. Expect a cold start. The worker's queries can keep [Neon](https://neon.com/pricing) active while running. Monitor compute hours, egress and storage. A full day at 2.5 seconds per delivery means 34,560 deliveries, so a continually running demo can exhaust a free database. No automatic pruning of ball history is enabled. Use the provider's usage dashboard and suspend the demo before exhausting limits.

The PRD requires fictional teams and a continuous game. A real feed would also require a schedule, attribution, coverage checks and rules for revised events and prediction locks. [CricketData](https://cricketdata.org/pricing/) lists 100 free requests per day and delayed data. No external cricket feed is used. The simulator uses fictional weights for match phase, batter slot, bowler role and chase urgency. Run pnpm simulate to replay 1,000 games with seed 42. These are balance checks for a game, not forecasts or empirical sport statistics.

The free configuration supersedes the original requirements for a local model, AI output on every ball and a single browser origin. The original public load, reliability and model quality gates still need separate verification.
