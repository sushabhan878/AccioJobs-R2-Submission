import { it, expect, vi, afterEach } from 'vitest'
import { freeModel, requestChoice } from './openrouter.ts'
import { databaseURL } from '../db/connection.ts'
afterEach(() => {
  vi.unstubAllGlobals()
})
it('restricts models to free routes', () => {
  expect(freeModel('openrouter/free')).toBe('openrouter/free')
  expect(() => freeModel('z-ai/glm-5.3')).toThrow()
})
it('uses constrained choices and rejects unexpected answers', async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ choices: [{ message: { content: '{"choice":"allow"}' } }] }),
    )
    .mockResolvedValueOnce(
      Response.json({ choices: [{ message: { content: '{"choice":"other"}' } }] }),
    )
  vi.stubGlobal('fetch', mock)
  expect(await requestChoice('test', 'classify', 'hello', ['allow'], 1000)).toBe('allow')
  const [url, init] = mock.mock.calls[0]
  expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
  expect(JSON.parse(init.body).response_format.json_schema.strict).toBe(true)
  await expect(requestChoice('test', 'classify', 'hello', ['allow'], 1000)).rejects.toThrow()
})
it('enforces direct TLS connections for Neon listeners', () => {
  expect(() => databaseURL('postgresql://ep-demo-pooler.us.neon.tech/db')).toThrow()
  expect(databaseURL('postgresql://ep-demo.us.neon.tech/db?sslmode=require')).toContain(
    'sslmode=verify-full',
  )
})
