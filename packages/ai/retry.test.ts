import { afterEach, expect, it, vi } from 'vitest'
import { cricketReply } from './openrouter.ts'

const reserve = vi.hoisted(() => vi.fn())
vi.mock('../db/index.ts', () => ({
  tx: (run: (c: object) => unknown) =>
    run({ query: (sql: string) => (sql.startsWith('insert') ? reserve() : {}) }),
}))
function reply(content: string) {
  return Response.json({ choices: [{ message: { content } }] })
}
function provider() {
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture')
  reserve.mockReset().mockReturnValue({ rowCount: 1 })
  const mock = vi.fn()
  vi.stubGlobal('fetch', mock)
  return mock
}
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
it('reserves both attempts when recovering from malformed output', async () => {
  const mock = provider()
    .mockResolvedValueOnce(reply('{'))
    .mockResolvedValueOnce(reply('{"kind":"answer","text":"A slip catches edges."}'))
  expect((await cricketReply('What is a slip?')).kind).toBe('answer')
  expect(mock).toHaveBeenCalledTimes(2)
  expect(reserve).toHaveBeenCalledTimes(2)
})
it('stops retrying when the free allowance runs out', async () => {
  const mock = provider().mockResolvedValueOnce(reply(''))
  reserve.mockReturnValueOnce({ rowCount: 1 }).mockReturnValueOnce({ rowCount: 0 })
  await expect(cricketReply('What is a slip?')).rejects.toThrow()
  expect(mock).toHaveBeenCalledTimes(1)
})
it('does not retry a filtered request', async () => {
  const mock = provider().mockResolvedValueOnce(
    Response.json({ choices: [{ finish_reason: 'content_filter' }] }),
  )
  await expect(cricketReply('Test')).rejects.toThrow('declined')
  expect(mock).toHaveBeenCalledTimes(1)
})
it('respects rate limits without retrying', async () => {
  const mock = provider().mockResolvedValueOnce(new Response(null, { status: 429 }))
  await expect(cricketReply('What is a slip?')).rejects.toThrow()
  expect(mock).toHaveBeenCalledTimes(1)
})
