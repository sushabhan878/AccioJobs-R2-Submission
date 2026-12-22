import pg from 'pg'
import { connectionString } from './index.ts'
export function listen(channel: 'wake' | 'events', callback: (id: string) => void) {
  let closed = false,
    client: pg.Client
  async function connect() {
    if (closed) return
    const c = (client = new pg.Client({ connectionString }))
    c.on('error', () => void c.end().catch(() => {}))
    c.once('end', () => {
      if (!closed) setTimeout(connect, 1500)
    })
    c.on('notification', (n) => callback(n.payload!))
    try {
      await c.connect()
      await c.query('listen ' + channel)
    } catch {
      await c.end().catch(() => {})
    }
  }
  void connect()
  return () => {
    closed = true
    return client.end()
  }
}
