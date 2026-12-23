import Fastify, { LogController } from 'fastify'
import ws from '@fastify/websocket'
import rate from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import { Readable } from 'node:stream'
import { register, collectDefaultMetrics } from 'prom-client'
import { head, history, snapshot, db, tick } from '../../packages/db/index.ts'
import { available } from '../../packages/ai/index.ts'
import { teams } from '../../packages/contracts/index.ts'
import { auth, user, fail } from './auth.ts'
import { social } from './social.ts'
import { room } from './hub.ts'
const app = Fastify({
  logger: true,
  logController: new LogController({ disableRequestLogging: true }),
  bodyLimit: 4096,
  ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  trustProxy: process.env.TRUST_PROXY === '1' ? (_: string, hop: number) => hop === 0 : false,
})
await app.register(ws, { options: { maxPayload: 256 } })
await app.register(rate, { global: false })
await app.register(swagger, { openapi: { info: { title: 'Krikbuzz Live', version: '1.0' } } })
const hub = room()
app.addHook('onClose', async () => {
  await hub.close()
  await db.end()
})
app.addHook('onRequest', async (req, res) => {
  res.header('Cache-Control', 'no-store')
  const origin = req.headers.origin
  if (origin && origin !== (process.env.ORIGIN || 'http://localhost:5174'))
    fail(403, 'ORIGIN', 'Untrusted origin.')
  if (origin) {
    res.header('Vary', 'Origin').header('Access-Control-Allow-Origin', origin)
    if (req.method === 'OPTIONS')
      return res
        .header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        .header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key')
        .header('Access-Control-Max-Age', '600')
        .code(204)
        .send()
  }
})
app.setErrorHandler((error, req, res) => {
  const err = error as Error & { code?: string; statusCode?: number }
  const status = err.code === '23505' ? 409 : (err.statusCode ?? 503)
  if (status === 429 && !res.hasHeader('Retry-After'))
    res.header('Retry-After', err.code === 'COOLDOWN' ? 10 : 60)
  if (status >= 500) app.log.error({ request: req.id, code: err.code }, 'Dependency failed')
  res.code(status).send({
    error: {
      code:
        status === 409 && err.code === '23505'
          ? 'DUPLICATE'
          : status === 503
            ? 'UNAVAILABLE'
            : (err.code ?? 'INVALID'),
      message:
        err.code === 'MODERATION_UNAVAILABLE'
          ? err.message
          : status === 503
            ? 'Service unavailable. Please retry.'
            : err.code === '23505'
              ? 'Already registered or submitted.'
              : err.message,
    },
  })
})
app.options('/api/*', async (_, reply) => reply.code(204).send())
app.setNotFoundHandler((_, res) =>
  res.code(404).send({ error: { code: 'NOT_FOUND', message: 'Match or route unavailable.' } }),
)
app.get('/api/health', async () => ({ status: 'ok' }))
app.get('/api/ready', async (_, res) => {
  const { fresh, backlog } = (
    await db.query(
      "select next_due_at>now()-interval '4 seconds' fresh,(select count(*)::int from ai_jobs) backlog from matches where id='demo'",
    )
  ).rows[0]
  return res.code(fresh ? 200 : 503).send({
    status: fresh ? 'ok' : 'stale',
    backlog,
    ai: (await available().catch(() => false)) && backlog < 5 ? 'configured' : 'fallback',
  })
})
app.get('/api/openapi.json', async () => app.swagger())
auth(app)
social(app)
app.get('/api/matches', async () => {
  const s = await snapshot()
  return {
    matches: [
      {
        id: 'demo',
        teams,
        status: 'live',
        innings: s.innings,
        over: Math.floor(s.score.legalBalls / 6) + 1,
        lastSeq: s.lastSeq,
        score: s.score,
        nextPredictionTarget: s.nextPredictionTarget,
      },
    ],
  }
})
app.get('/api/matches/demo', async () => ({ ...(await snapshot()), teams, id: 'demo' }))
app.post('/api/matches/demo/simulate', async (req) => {
  const u = await user(req)
  if (u.role !== 'admin') fail(403, 'FORBIDDEN', 'Admin only.')
  return tick(u.id)
})
function cursor(s = '0', h: number) {
  if (typeof s !== 'string' || !/^(0|[1-9]\d*)$/.test(s) || !Number.isSafeInteger(+s) || +s > h)
    fail(400, 'INVALID_CURSOR', 'Invalid replay cursor.')
  return +s
}
app.get<{ Querystring: { since?: string } }>('/api/matches/demo/balls', async (req, res) => {
  const h = await head()
  let n = cursor(req.query.since, h)
  async function* stream() {
    yield '{"balls":['
    let first = true
    while (n < h) {
      const batch = await history(n, h)
      if (!batch.length) throw Error('History gap')
      for (const b of batch) {
        yield (first ? '' : ',') + JSON.stringify(b)
        first = false
        n = b.seq
      }
    }
    yield ']}'
  }
  return res.type('application/json').send(Readable.from(stream()))
})
app.get<{ Querystring: { matchId: string; since?: string } }>(
  '/ws',
  {
    websocket: true,
    preValidation: async (req) => {
      if (req.query.matchId !== 'demo') fail(404, 'UNKNOWN', 'Match unavailable.')
      cursor(req.query.since, await head())
    },
  },
  (socket, req) => {
    void hub.join(socket, Number(req.query.since ?? 0))
  },
)
collectDefaultMetrics()
const metrics = Fastify()
metrics.get('/metrics', async (_, res) =>
  res.type(register.contentType).send(await register.metrics()),
)
await metrics.listen({ host: '127.0.0.1', port: Number(process.env.METRICS_PORT ?? 9091) })
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 3000) })
for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, async () => {
    await metrics.close()
    await app.close()
  })
