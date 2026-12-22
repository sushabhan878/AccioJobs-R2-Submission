// One Render web service supervises two independent Node processes.
import { fork } from 'node:child_process'
import { once } from 'node:events'
if (!process.env.DATABASE_URL || !process.env.ORIGIN)
  throw Error('Set DATABASE_URL and ORIGIN in Render.')
const origin = new URL(process.env.ORIGIN)
if (origin.origin !== process.env.ORIGIN || (process.env.RENDER && origin.protocol !== 'https:'))
  throw Error('ORIGIN must be the exact HTTPS origin without a trailing slash.')
function start(file) {
  return fork(file, [], { execArgv: ['--import', 'tsx'], silent: false })
}
const migration = start('packages/db/migrate.ts')
const [code] = await once(migration, 'exit')
if (code !== 0) throw Error('PostgreSQL migration failed')
const children = [start('apps/api/index.ts'), start('apps/worker/index.ts')]
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM')
  setTimeout(() => {
    for (const child of children) if (child.exitCode === null) child.kill('SIGKILL')
  }, 10000).unref()
}
for (const child of children) child.on('exit', () => stop(1))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0))
