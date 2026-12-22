import type { FastifyInstance } from 'fastify'
import { Type as T } from '@sinclair/typebox'
import { prediction, buckets, type Bucket } from '../../packages/contracts/index.ts'
import { db, tx, publish } from '../../packages/db/index.ts'
import { ask, moderate } from '../../packages/ai/index.ts'
import { user, fail } from './auth.ts'
const pending = new Map<string, { text: string; result: Promise<unknown> }>()
async function oncePerMessage(id: string | undefined, text: string, send: () => Promise<unknown>) {
  if (!id) return send()
  const existing = pending.get(id)
  if (existing) {
    if (existing.text !== text) fail(409, 'KEY_CONFLICT', 'Message key already used.')
    return existing.result
  }
  const result = send()
  pending.set(id, { text, result })
  try {
    return await result
  } finally {
    pending.delete(id)
  }
}
const root = '/api/matches/demo/'
const picks = `select innings,over_no as "over",bucket,points,case when settled_seq is null then 'pending' when points is null then 'void' else 'settled' end status from predictions where match_id='demo' and user_id=$1`
const messages = `select c.id,c.user_id as "userId",name,match_id as "matchId",body as text,c.created_at as "createdAt" from chat c join users u on c.user_id=u.id where match_id='demo'`
export function social(app: FastifyInstance) {
  app.post<{ Body: { innings: number; over: number; bucket: Bucket } }>(
    root + 'predictions',
    {
      schema: {
        body: T.Object(
          {
            innings: T.Integer({ minimum: 1 }),
            over: T.Integer({ minimum: 1, maximum: 20 }),
            bucket: T.Union(buckets.map((x) => T.Literal(x))),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (req) => {
      const u = await user(req),
        { innings, over, bucket } = req.body
      return tx(async (c) => {
        const target = prediction(
          (await c.query("select state from matches where id='demo' for update")).rows[0].state,
        )
        if (target?.innings !== innings || target.over !== over)
          fail(409, 'OVER_LOCKED', 'This over is closed.')
        await c.query(
          "insert into predictions(match_id,innings,over_no,user_id,bucket) values('demo',$1,$2,$3,$4)",
          [innings, over, u.id, bucket],
        )
        return { innings, over, bucket, status: 'pending', points: null }
      })
    },
  )
  app.get(root + 'predictions/me', async (req) => ({
    predictions: (
      await db.query(
        picks +
          " and (innings+1)/2=(select (state->>'gameId')::int from matches where id='demo') order by innings desc,over_no desc",
        [(await user(req)).id],
      )
    ).rows,
  }))
  app.get<{ Querystring: { gameId?: string } }>(root + 'leaderboard', async (req) => {
    const who = req.headers.authorization ? await user(req) : null
    return tx(async (c) => {
      const m = (await c.query("select * from matches where id='demo'")).rows[0]
      const gameId = Number(req.query.gameId ?? m.state.gameId)
      if (!Number.isSafeInteger(gameId) || gameId < 1 || gameId > m.state.gameId)
        fail(400, 'INVALID_GAME', 'Invalid game.')
      const rows = (
        await c.query(
          `select * from (select row_number() over(order by points desc,hits desc,user_id)::int rank,user_id as "userId",name,points,hits as "exactHits" from standings join users on user_id=id where match_id='demo' and game_id=$1) r where rank<=10 or "userId"=$2 order by rank`,
          [gameId, who?.id],
        )
      ).rows
      return {
        gameId,
        throughSeq: Number(m.last_seq),
        leaderboard: rows.slice(0, 10),
        me: rows.find((r) => r.userId === who?.id),
      }
    }, true)
  })
  app.get<{ Querystring: { before?: string } }>(root + 'chat', async (req) => {
    const before = req.query.before
    if (before !== undefined && (!/^\d+$/.test(before) || !Number.isSafeInteger(+before)))
      fail(400, 'INVALID_CURSOR', 'Invalid message cursor.')
    const rows = (
      await db.query(
        messages + ' and ($1::bigint is null or c.id<$1) order by c.id desc limit 50',
        [before],
      )
    ).rows.reverse()
    return { messages: rows, before: rows[0]?.id }
  })
  app.post<{ Body: { text: string } }>(
    root + 'chat',
    {
      schema: {
        body: T.Object({ text: T.String({ maxLength: 280 }) }, { additionalProperties: false }),
      },
    },
    async (req) => {
      const u = await user(req),
        text = req.body.text.normalize('NFKC').trim(),
        key = req.headers['idempotency-key']
      if (
        !text ||
        [...text].length > 280 ||
        (key !== undefined && (typeof key !== 'string' || !key.trim() || key.length > 100))
      )
        fail(400, 'INVALID', 'Check message.')
      return oncePerMessage(key ? u.id + ':' + key : undefined, text, async () => {
        const prior = await tx(async (c) => {
          await c.query('select id from users where id=$1 for update', [u.id])
          if (key) {
            const existing = (
              await c.query(messages + ' and c.user_id=$1 and request_id=$2', [u.id, key])
            ).rows[0]
            if (existing && existing.text !== text)
              fail(409, 'KEY_CONFLICT', 'Message key already used.')
            if (existing) return existing
          }
          if (
            (
              await c.query(
                "select 1 from chat_attempts where user_id=$1 and at>clock_timestamp()-interval '10 seconds'",
                [u.id],
              )
            ).rows.length >= 5
          )
            fail(429, 'COOLDOWN', 'Wait ten seconds before chatting.')
          await c.query('insert into chat_attempts(user_id) values($1)', [u.id])
        })
        if (prior) return prior
        if (
          !(await moderate(text).catch(() =>
            fail(
              503,
              'MODERATION_UNAVAILABLE',
              'Chat moderation is unavailable. Your message was not posted.',
            ),
          ))
        )
          fail(422, 'BLOCKED', 'Message blocked by moderation.')
        return tx(async (c) => {
          const row = (
            await c.query(
              "insert into chat(match_id,user_id,body,request_id) values('demo',$1,$2,$3) on conflict(user_id,request_id) do nothing returning id",
              [u.id, text, key],
            )
          ).rows[0]
          if (!row) {
            const previous = (
              await c.query(messages + ' and c.user_id=$1 and request_id=$2', [u.id, key])
            ).rows[0]
            if (previous?.text !== text) fail(409, 'KEY_CONFLICT', 'Message key already used.')
            return previous
          }
          const msg = (await c.query(messages + ' and c.id=$1', [row.id])).rows[0]
          await publish(c, { type: 'chat', messageId: row.id, ...msg })
          return msg
        })
      })
    },
  )
  app.post<{ Body: { question: string } }>(
    root + 'ask',
    {
      config: { rateLimit: { max: 10, timeWindow: 60000 } },
      schema: {
        body: T.Object(
          { question: T.String({ minLength: 1, maxLength: 300 }) },
          { additionalProperties: false },
        ),
      },
    },
    async (req) => {
      const q = req.body.question.trim()
      if (!q) fail(400, 'EMPTY_QUESTION', 'Enter a question.')
      return ask(q)
    },
  )
}
