import { createHash, randomBytes } from 'node:crypto'
import argon from 'argon2'
import { Type as T } from '@sinclair/typebox'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { db, tx } from '../../packages/db/index.ts'
export function fail(statusCode: number, code: string, message: string): never {
  throw Object.assign(Error(message), { statusCode, code })
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const token = (req: FastifyRequest) =>
  digest(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? '')
export async function user(req: FastifyRequest) {
  const u = (
    await db.query(
      'select id,name,email,role from users join sessions on user_id=id where token_hash=$1 and revoked_at is null and expires_at>now()',
      [token(req)],
    )
  ).rows[0]
  return u ?? fail(401, 'UNAUTHORIZED', 'Sign in again.')
}
let active = 0
export function auth(app: FastifyInstance) {
  const fields = {
    email: T.String({ maxLength: 254 }),
    password: T.String({ minLength: 12, maxLength: 128 }),
  }
  for (const signup of [true, false]) {
    app.post<{ Body: { email: string; password: string; name?: string } }>(
      '/api/auth/' + (signup ? 'signup' : 'login'),
      {
        config: { rateLimit: { max: 15, timeWindow: 60000 } },
        schema: {
          body: T.Object(signup ? { ...fields, name: T.String({ maxLength: 40 }) } : fields, {
            additionalProperties: false,
          }),
        },
      },
      async (req) => {
        const email = req.body.email.trim().toLowerCase(),
          name = req.body.name?.trim(),
          password = req.body.password
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (signup && (!name || name.length < 2)))
          fail(400, 'INVALID', 'Check email and display name.')
        await tx(async (c) => {
          const account = digest(email)
          await c.query('select pg_advisory_xact_lock(hashtext($1))', [account])
          if (
            (
              await c.query(
                "select 1 from auth_attempts where account=$1 and at>clock_timestamp()-interval '1 minute'",
                [account],
              )
            ).rows.length >= 10
          )
            fail(429, 'BUSY', 'Too many attempts. Wait one minute.')
          await c.query('insert into auth_attempts(account) values($1)', [account])
        })
        if (active >= 4) fail(429, 'BUSY', 'Try again shortly.')
        active++
        try {
          let account
          if (signup) {
            const hash = await argon.hash(password, {
              type: argon.argon2id,
              memoryCost: 19456,
              timeCost: 2,
              parallelism: 1,
            })
            account = (
              await db.query(
                'insert into users(email,name,password_hash) values($1,$2,$3) returning id,name,email,role',
                [email, name, hash],
              )
            ).rows[0]
          } else {
            const row = (await db.query('select * from users where email=$1', [email])).rows[0]
            if (!row || !(await argon.verify(row.password_hash, password)))
              fail(401, 'INVALID_LOGIN', 'Invalid email or password.')
            account = { id: row.id, name: row.name, email, role: row.role }
          }
          const bearer = randomBytes(32).toString('hex')
          await db.query("insert into sessions values($1,$2,now()+interval '24 hours')", [
            digest(bearer),
            account.id,
          ])
          return { token: bearer, user: account }
        } finally {
          active--
        }
      },
    )
  }
  app.post('/api/auth/logout', async (req) => {
    await user(req)
    await db.query('update sessions set revoked_at=now() where token_hash=$1', [token(req)])
    return { revoked: true }
  })
}
