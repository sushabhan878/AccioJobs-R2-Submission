import { preview } from 'vite'
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
process.env.WEB_URL = 'http://localhost:4173'
process.env.OFFLINE = '1'
const api = spawn(process.execPath, ['--import', 'tsx', 'apps/api/index.ts'], {
  env: { ...process.env, PORT: '3983', METRICS_PORT: '3984', ORIGIN: process.env.WEB_URL },
  stdio: 'inherit',
})
const server = await preview({ root: 'apps/web', preview: { port: 4173, strictPort: true } })
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch('http://127.0.0.1:3983/api/health').catch(() => false)) break
    await sleep(100)
  }
  await import('./browser.ts')
} finally {
  api.kill()
  await server.close()
}
