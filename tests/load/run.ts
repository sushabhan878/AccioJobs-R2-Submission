import WebSocket from 'ws'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const url = process.env.BASE_URL ?? 'http://127.0.0.1:3000',
  match = url + '/api/matches/demo'
const since = (await (await fetch(match)).json()).lastSeq
const start = Date.now(),
  delay: number[] = [],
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
        socket.on('error', reject)
        socket.on('close', () => {
          failed = true
        })
        socket.on('message', (raw) => {
          const e = JSON.parse(String(raw))
          if (e.type === 'ready') {
            live = true
            resolve()
          }
          if (e.type === 'ball') {
            received[i].push(e.seq)
            if (live) delay.push(Date.now() - Date.parse(e.occurredAt))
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
for (const list of received)
  assert.deepEqual(
    list.slice(0, balls.length),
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
await writeFile('docs/load-' + start + '.json', JSON.stringify({ report, delay, received }))
assert(balls.length && report.misses === 0 && maxGap <= 3000)
