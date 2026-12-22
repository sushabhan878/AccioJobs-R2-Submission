import WebSocket from 'ws'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const url = process.env.BASE_URL ?? 'http://127.0.0.1:3000',
  match = url + '/api/matches/demo'
const since = (await (await fetch(match)).json()).lastSeq
const start = Date.now(),
  timings: { seq: number; ms: number }[] = [],
  received: number[][] = [],
  clients: WebSocket[] = []
let failed = false
await Promise.all(
  Array.from(
    { length: 50 },
    (_, i) =>
      new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(url.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
        clients.push(socket)
        received[i] = []
        let live = false
        const timer = setTimeout(() => {
          socket.terminate()
          reject(Error('Socket readiness timeout'))
        }, 90000)
        socket.on('error', reject)
        socket.on('close', () => {
          clearTimeout(timer)
          failed = true
          if (!live) reject(Error('Disconnected before ready'))
        })
        socket.on('message', (raw) => {
          const e = JSON.parse(String(raw))
          if (e.type === 'ready') {
            clearTimeout(timer)
            live = true
            resolve()
          }
          if (e.type === 'ball') {
            received[i].push(e.seq)
            if (live) timings.push({ seq: e.seq, ms: Date.now() - Date.parse(e.occurredAt) })
          }
        })
      }),
  ),
)
await new Promise((r) => setTimeout(r, Number(process.env.SECONDS ?? 600) * 1000))
const { balls } = await (await fetch(match + '/balls?since=' + since)).json()
await new Promise((r) => setTimeout(r, 1000))
assert(!failed)
clients.forEach((c) => c.close())
const end = balls.at(-1)?.seq ?? since
const delay = timings.filter((t) => t.seq <= end).map((t) => t.ms)
const measured = received.map((list) => list.filter((seq) => seq <= end))
for (const list of measured)
  assert.deepEqual(
    list,
    balls.map((b: { seq: number }) => b.seq),
  )
delay.sort((a, b) => a - b)
const maxGap = Math.max(
  ...balls
    .slice(1)
    .map(
      (b: { occurredAt: string }, i: number) =>
        Date.parse(b.occurredAt) - Date.parse(balls[i].occurredAt),
    ),
)
const report = {
  url,
  start,
  region: process.env.REGION ?? 'local',
  clock: process.env.CLOCK ?? 'same host',
  since,
  balls: balls.length,
  clients: clients.length,
  receptions: delay.length,
  percentiles: [0.5, 0.95, 0.99, 1].map((p) => delay[Math.ceil(delay.length * p) - 1]),
  misses: delay.filter((d) => d >= 1000).length,
  maxGap,
}
console.log(report)
await writeFile(
  'docs/load-' + start + '.json',
  JSON.stringify({ report, delay, received: measured }),
)
assert(balls.length >= 2 && delay.length > 0 && report.misses === 0 && maxGap <= 3000)
