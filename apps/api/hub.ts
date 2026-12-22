import type { WebSocket } from 'ws'
import { db, head, history } from '../../packages/db/index.ts'
import { subscribe } from '../../packages/db/bus.ts'
import { Gauge } from 'prom-client'
const connections = new Gauge({ name: 'krik_sockets', help: 'Connected fans' })
type Fan = { ws: WebSocket; cursor: number; live: boolean; missed: number }
export function room() {
  const fans = new Set<Fan>()
  let high = 0,
    busy = false
  function send(f: Fan, frame: string) {
    if (f.ws.readyState !== 1) return
    if (f.ws.bufferedAmount >= 1048576) {
      f.ws.close(1013)
      return
    }
    f.ws.send(frame)
  }
  async function reconcile() {
    if (busy || !fans.size) return
    busy = true
    try {
      const h = await head()
      const active = [...fans].filter((f) => f.live)
      if (!active.length) {
        high = h
        return
      }
      let low = Math.min(...active.map((f) => f.cursor))
      while (low < h) {
        const batch = await history(low, h)
        if (!batch.length) throw Error('Missing sequence')
        for (const b of batch) {
          const frame = JSON.stringify(b)
          for (const f of fans)
            if (f.live && f.cursor === b.seq - 1) {
              send(f, frame)
              f.cursor = b.seq
            }
          low = b.seq
        }
      }
      high = Math.max(h, high)
    } catch {
      console.error('Reconciliation failed')
    } finally {
      busy = false
    }
  }
  const stop = subscribe((id) => {
    if (!fans.size) return
    void db
      .query('select payload from outbox where id=$1', [id])
      .then(({ rows }) => {
        const event = rows[0]?.payload
        if (!event) return
        if (event.type === 'ball') return reconcile()
        const frame = JSON.stringify(event)
        for (const f of fans) if (f.live) send(f, frame)
      })
      .catch(() => {})
  })
  const poll = setInterval(reconcile, 250)
  const ping = setInterval(() => {
    for (const f of fans)
      if (f.missed++ >= 2) f.ws.terminate()
      else f.ws.ping()
  }, 20000)
  async function join(ws: WebSocket, cursor: number) {
    const f = { ws, cursor, live: false, missed: 0 }
    fans.add(f)
    connections.inc()
    ws.on('pong', () => (f.missed = 0))
    ws.on('close', () => {
      fans.delete(f)
      connections.dec()
    })
    ws.on('message', () => ws.close(1008))
    try {
      let h = await head()
      while (ws.readyState === 1) {
        if (f.cursor >= Math.max(h, high)) {
          f.live = true
          send(f, JSON.stringify({ type: 'ready', throughSeq: f.cursor }))
          return
        }
        h = Math.max(h, high)
        const batch = await history(f.cursor, h)
        if (!batch.length) throw Error()
        for (const b of batch) {
          while (ws.readyState === 1 && ws.bufferedAmount > 512000)
            await new Promise((r) => setTimeout(r, 25))
          if (ws.readyState !== 1) return
          send(f, JSON.stringify(b))
          f.cursor = b.seq
        }
        if (f.cursor === h) h = await head()
      }
    } catch {
      ws.close(1011)
    }
  }
  return {
    join,
    close: async () => {
      clearInterval(poll)
      clearInterval(ping)
      for (const f of fans) f.ws.close(1012)
      await stop()
    },
  }
}
