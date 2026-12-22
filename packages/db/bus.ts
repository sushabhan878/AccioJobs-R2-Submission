import { createClient } from 'redis'
import { listen } from './listen.ts'
const channel = 'krik:demo'
function connection() {
  if (!process.env.REDIS_URL) return
  const client = createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true })
  client.on('error', () => console.warn('Redis unavailable, using Postgres'))
  void client.connect().catch(() => {})
  return client
}
export function publisher() {
  const client = connection()
  return {
    send: (id: string) => {
      if (client?.isReady) void client.publish(channel, id).catch(() => {})
    },
    close: () => {
      if (client?.isOpen) client.destroy()
    },
  }
}
export function subscribe(receive: (id: string) => void) {
  const client = connection()
  const recent = new Set<string>()
  function notify(id: string) {
    if (recent.has(id) || !/^\d+$/.test(id)) return
    recent.add(id)
    if (recent.size > 1024) recent.delete(recent.values().next().value!)
    receive(id)
  }
  client?.once('ready', () => void client.subscribe(channel, notify).catch(() => {}))
  const stop = listen('events', notify)
  return async () => {
    if (client?.isOpen) client.destroy()
    await stop()
  }
}
