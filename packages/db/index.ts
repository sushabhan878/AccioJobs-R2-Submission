import pg from 'pg'
import { advance, bucket, points } from '../cricket/index.ts'
import { buckets, type State, type Ball } from '../contracts/index.ts'
import { draw } from '../cricket/index.ts'
import { databaseURL } from './connection.ts'
export const connectionString = databaseURL()
export const db = new pg.Pool({ connectionString, max: 6, connectionTimeoutMillis: 12000 })
db.on('error', () => console.error('Database connection interrupted'))
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>, read = false) {
  const c = await db.connect()
  try {
    await c.query(read ? 'begin isolation level repeatable read read only' : 'begin')
    const result = await fn(c)
    await c.query('commit')
    return result
  } catch (e) {
    await c.query('rollback')
    throw e
  } finally {
    c.release()
  }
}
export async function publish(c: pg.PoolClient, payload: object) {
  await c.query('insert into outbox(payload) values($1)', [payload])
  await c.query("select pg_notify('wake','demo')")
}
export async function tick(actor?: string) {
  return tx(async (c) => {
    const m = (await c.query("select * from matches where id='demo' for update")).rows[0]
    const now = (await c.query('select clock_timestamp() as t')).rows[0].t as Date
    const advanced = now >= m.next_due_at
    let nextDueAt = m.next_due_at
    if (advanced) {
      const s: State = m.state
      const { rng, outcome } = draw(s, Number(m.rng))
      const { ball: b, next } = advance(s, outcome, Number(m.last_seq) + 1, now.toISOString())
      await c.query("insert into balls values('demo',$1,$2,$3,$4)", [b.seq, b.innings, b.over, b])
      await c.query(
        "update innings set state=$1,final_seq=$2 where match_id='demo' and innings=$3",
        [next.innings === s.innings ? next : b, b.inningsEnd ? b.seq : null, s.innings],
      )
      if (b.inningsEnd)
        await c.query("insert into innings values('demo',$1,$2,$3)", [
          next.innings,
          next.gameId,
          next,
        ])
      nextDueAt = (
        await c.query(
          "update matches set state=$1,rng=$2,last_seq=$3,next_due_at=$4::timestamptz+interval '2500 milliseconds',result=coalesce($5,result) where id='demo' returning next_due_at",
          [next, rng, b.seq, now, b.result],
        )
      ).rows[0].next_due_at
      if (
        process.env.OPENROUTER_API_KEY?.trim() &&
        process.env.AI_COMMENTARY === 'wickets' &&
        b.wicket
      )
        await c.query("insert into ai_jobs(match_id,seq) values('demo',$1)", [b.seq])
      await publish(c, b)
      if (b.overEnd) {
        const awards = buckets.map((x) => points(bucket(b.overRuns), x))
        await c.query(
          `with settled as (update predictions set settled_seq=$1,points=case bucket when '0-5' then $2::int when '6-10' then $3::int else $4::int end where match_id='demo' and innings=$5 and over_no=$6 and settled_seq is null returning *)
insert into standings select match_id,$7,user_id,points,(points=10)::int,1 from settled
on conflict(match_id,game_id,user_id) do update set points=standings.points+excluded.points,hits=standings.hits+excluded.hits,settled=standings.settled+1`,
          [b.seq, ...awards, b.innings, b.over, b.gameId],
        )
        await publish(c, { type: 'leaderboard', gameId: b.gameId, throughSeq: b.seq })
      }
      if (b.inningsEnd) {
        await c.query(
          "update predictions set settled_seq=$1 where match_id='demo' and innings=$2 and settled_seq is null",
          [b.seq, b.innings],
        )
        await publish(c, { type: 'innings_end', innings: b.innings, finalSeq: b.seq })
      }
    }
    const status = {
      status: 'running',
      advanced,
      nextDueAt,
      waitMs: Math.max(0, nextDueAt.getTime() - now.getTime()),
    }
    if (actor)
      await c.query("insert into audit(actor,action,outcome) values($1,'simulate',$2)", [
        actor,
        status,
      ])
    return status
  })
}
export async function history(
  since: number,
  head: number,
  c: pg.PoolClient | pg.Pool = db,
): Promise<Ball[]> {
  return (
    await c.query(
      `select event,line,revision from balls left join commentary using(match_id,seq) where match_id='demo' and seq>$1 and seq<=$2 order by seq limit 360`,
      [since, head],
    )
  ).rows.map((r) => ({
    ...r.event,
    commentary: r.line ?? undefined,
    revision: r.revision ?? undefined,
  }))
}
export async function head() {
  return Number((await db.query("select last_seq from matches where id='demo'")).rows[0].last_seq)
}
export async function snapshot() {
  return tx(async (c) => {
    const m = (await c.query("select *,now() as time from matches where id='demo'")).rows[0]
    const lastSeq = Number(m.last_seq),
      s: State = m.state
    const balls = await history(Math.max(0, lastSeq - 30), lastSeq, c)
    const current = await history(
      Number(
        (
          await c.query(
            "select coalesce(min(seq),$2::bigint+1)-1 n from balls where match_id='demo' and innings=$1",
            [s.innings, lastSeq],
          )
        ).rows[0].n,
      ),
      lastSeq,
      c,
    )
    const card = current.filter((b) => b.innings === s.innings)
    const scorecard = Array.from({ length: 11 }, (_, i) => {
      const player = s.team * 11 + i,
        bat = card.filter((b) => b.strikerId === player)
      return {
        player,
        runs: bat.reduce((a, b) => a + b.batRuns, 0),
        balls: bat.filter((b) => b.legal).length,
        fours: bat.filter((b) => b.batRuns === 4).length,
        sixes: bat.filter((b) => b.batRuns === 6).length,
        out: bat.some((b) => b.wicket),
      }
    })
    const bowling = Array.from({ length: 5 }, (_, i) => {
      const player = (1 - s.team) * 11 + 6 + i,
        spell = card.filter((b) => b.bowlerId === player)
      return {
        player,
        balls: spell.filter((b) => b.legal).length,
        runs: spell.reduce((a, b) => a + b.batRuns + b.extras, 0),
        wickets: spell.filter((b) => b.wicket).length,
      }
    })
    return {
      ...s,
      lastSeq,
      balls,
      scorecard,
      bowling,
      result: m.result,
      serverTime: m.time,
      nextPredictionTarget: prediction(s),
    }
  }, true)
}
import { prediction } from '../contracts/index.ts'
