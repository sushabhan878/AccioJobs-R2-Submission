# Operations

For the primary deployment see [Render, Vercel, Neon and OpenRouter](deployment.md). Compose is an optional self-hosted alternative.

## Configuration

| Setting | Purpose |
| --- | --- |
| DATABASE_URL | Native processes default to postgres://postgres:kriklocal@127.0.0.1:55432/postgres. Compose constructs the internal URL. |
| HOST, PORT | API defaults to 127.0.0.1 and 3000. |
| ORIGIN | Exact browser origin without trailing slash. Development uses http://localhost:5174. |
| METRICS_PORT | Loopback Prometheus endpoint /metrics on 9091. Process metrics and connected fans only. |
| TRUST_PROXY | Set 1 only behind one trusted reverse proxy. Never expose that backend directly. |
| OPENROUTER_API_KEY | Optional server-side credential. See deployment guide for model, limits and fallbacks. |
| REDIS_URL | Optional additional notification transport. PostgreSQL stays authoritative. |
| DB_PASSWORD | Compose-only database secret. Use a random URL-safe value. |
| DOMAIN, UPSTREAMS | Caddy site address and backend addresses. |

The native application scripts load the root .env. Compose additionally uses DB_PASSWORD, DOMAIN and UPSTREAMS. Avoid placing secrets or account data in the repository or shared storage.

## Compose evaluation

Docker Engine was unavailable during local development. Both profile configurations need runtime validation. Pin image digests after ARM64 smoke testing.

1. Copy .env.example to .env and set DB_PASSWORD. Use ORIGIN=http://localhost for local Compose. For HTTPS, set DOMAIN to a hostname with working DNS and ORIGIN to its exact HTTPS origin. Restrict public inbound traffic to Caddy on 80 and 443 and separate operator access.
2. Run the commands below from the repository root. Migrations run before the API and worker.
3. Confirm /api/health, /api/ready, the socket upgrade, and commentary progress. Chat fails closed while inference is unavailable.

```sh
docker compose config --quiet
docker compose up -d postgres
docker compose up -d --build
docker compose ps
docker compose logs --tail=50 api worker
```

To evaluate two gateways, set REDIS_URL and UPSTREAMS as shown in .env.example and run `docker compose --profile dual up -d --build`. Inspect both API logs and independently verify socket distribution before claiming multi-process results. Caddy and both gateways still share one host. Use `docker compose --profile dual down` without volume removal to stop.

## Monitoring and recovery

Check /api/ready for stale simulator deadlines and AI backlog. Monitor CPU, memory, volume space, event age and failed model requests. A rising queue indicates the model is falling behind. Optional wicket commentary uses leases. Failed model requests fall back to recorded facts. Chat attempts expire after an hour, approved messages after 30 days and published outbox entries after 24 hours. Delivery history is retained. Plan capacity before reaching 70% and 85% disk usage.

Use a dedicated independent encrypted backup destination. The example below uses a POSIX shell and age. Set BACKUP_DIR to the mounted backup directory, RECIPIENT to the operator public recipient and IDENTITY to the offline restore identity file. Run nightly with seven successful generations and rehearse restoration weekly. Scheduling and rotation are operator tasks remaining before launch.

```bash
set -euo pipefail
stamp=$(date -u +%Y%m%dT%H%M%SZ)
archive="$BACKUP_DIR/krik-$stamp.dump.age"
docker compose exec -T postgres pg_dump -Fc -U krik krik | age -r "$RECIPIENT" -o "$archive"
test -s "$archive"
```

Restore into a new database. Use a separate evaluation host when possible. Set archive to the chosen backup path and use a fresh restore name each time.

```bash
set -euo pipefail
restore=krik_restore_$(date -u +%Y%m%d%H%M%S)
docker compose exec -T postgres createdb -U krik "$restore"
age -d -i "$IDENTITY" "$archive" | docker compose exec -T postgres pg_restore --exit-on-error --no-owner -U krik -d "$restore"
docker compose exec -T postgres psql -U krik -d "$restore" -c "select last_seq,(select max(seq) from balls where match_id='demo') as replay_head from matches where id='demo'"
```

Record both sequence values, check for gaps and run isolated application smoke tests before any cutover. Stop writers before changing databases. Disclose lost history and reset stale client snapshots after rollback. These commands are a procedure to rehearse. No backup, public deployment or failover has been executed.
