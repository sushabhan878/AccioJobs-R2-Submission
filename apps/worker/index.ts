import { db, tx, publish, tick } from '../../packages/db/index.ts'
import { listen } from '../../packages/db/listen.ts'
import { publisher } from '../../packages/db/bus.ts'
import { model } from '../../packages/ai/openrouter.ts'
import { describe } from '../../packages/contracts/index.ts'
import { comment } from '../../packages/ai/index.ts'
import { setTimeout as sleep } from 'node:timers/promises'
let running = true
function loop(task: () => Promise<unknown>, delay: number) {
  let busy = false
  async function run() {
    if (busy || !running) return
    busy = true
    try {
      await task()
    } catch {
      console.error(JSON.stringify({ task: task.name, error: 'iteration failed' }))
    } finally {
      busy = false
    }
  }
  const timer = setInterval(run, delay)
  void run()
  return {
    run,
    timer,
    get busy() {
      return busy
    },
  }
}
const bus = publisher()
async function relay() {
  const ids = await tx(async (c) => {
    const rows = (
      await c.query(
        'select id from outbox where published_at is null order by id limit 64 for update skip locked',
      )
    ).rows
    for (const row of rows)
      await c.query(
        "update outbox set published_at=clock_timestamp() where id=$1 returning pg_notify('events',id::text)",
        [row.id],
      )
    return rows
  })
  for (const row of ids) bus.send(row.id)
}
async function annotate() {
  const job = (
    await db.query(
      `update ai_jobs set due=now()+interval '30 seconds',attempts=attempts+1 where match_id='demo' and seq=(select seq from ai_jobs where match_id='demo' and due<=now() order by due limit 1 for update skip locked) returning seq,attempts`,
    )
  ).rows[0]
  if (!job) return
  try {
    const b = (
      await db.query("select event from balls where match_id='demo' and seq=$1", [job.seq])
    ).rows[0].event
    const generated =
      process.env.AI_COMMENTARY === 'wickets' && b.wicket
        ? await comment(b).catch(() => null)
        : null
    const line = generated ?? describe(b)
    await tx(async (c) => {
      if (
        (
          await c.query(
            "insert into commentary(match_id,seq,line,model,source) values('demo',$1,$2,$3,$4) on conflict do nothing",
            [job.seq, line, generated ? model : null, generated ? 'ai' : 'factual'],
          )
        ).rowCount
      )
        await publish(c, { type: 'commentary', ballSeq: b.seq, commentary: line, revision: 1 })
      await c.query("delete from ai_jobs where match_id='demo' and seq=$1", [job.seq])
    })
  } catch {
    await db.query(
      "update ai_jobs set due=now()+$2*interval '1 second' where match_id='demo' and seq=$1",
      [job.seq, Math.min(60, 2 ** job.attempts)],
    )
  }
}
// Schedule a single due-time check, keeping the database row lock authoritative.
let nextCheck = 0
async function simulate() {
  if (performance.now() < nextCheck) return
  const started = performance.now()
  const { waitMs } = await tick()
  nextCheck = started + waitMs
}
const sender = loop(relay, 500),
  stop = listen('wake', sender.run)
const loops = [
  sender,
  loop(simulate, 50),
  loop(annotate, 2500),
  loop(async function cleanup() {
    await db.query(
      "delete from auth_attempts where at<now()-interval '1 hour';delete from chat_attempts where at<now()-interval '1 hour';delete from outbox where published_at<now()-interval '24 hours';delete from chat where created_at<now()-interval '30 days'",
    )
  }, 3600000),
]
for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, async () => {
    running = false
    bus.close()
    for (const l of loops) clearInterval(l.timer)
    await stop()
    while (loops.some((l) => l.busy)) await sleep(100)
    await db.end()
  })
