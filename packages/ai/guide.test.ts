import { expect, it, vi } from 'vitest'
import { ask } from './index.ts'
import { cricketReply } from './openrouter.ts'
import { snapshot } from '../db/index.ts'
vi.mock('./openrouter.ts', () => ({ cricketReply: vi.fn(), available: vi.fn() }))
vi.mock('../db/index.ts', () => ({
  snapshot: vi.fn(async () => ({
    score: { runs: 85, wickets: 3, overs: '12.1', legalBalls: 73, runRate: 6.98 },
    innings: 1,
    team: 0,
    lastSeq: 74,
    balls: [],
    scorecard: [{ player: 0, runs: 45, balls: 33, fours: 4, sixes: 1 }],
    bowling: [],
  })),
}))
it('explains a new innings without inventing a top scorer', async () => {
  const state = await snapshot()
  vi.mocked(snapshot).mockResolvedValueOnce({
    ...state,
    score: { runs: 1, wickets: 0, overs: '0.0', legalBalls: 0, runRate: null },
    scorecard: [],
  })
  const result = await ask('Who is the top scorer?')
  expect(result.answer).toContain('No legal deliveries')
  expect(result.evidence.stat).toBe('top')
})
it('uses verified match data and local definitions before the provider', async () => {
  expect((await ask('Could you please tell me the current score right now?')).answer).toContain(
    '85/3',
  )
  expect((await ask('How does a free hit work?')).answer).toContain('no-ball')
  expect((await ask('What is LBW?')).answer).toContain('leg before wicket')
  expect((await ask('Give me the score')).answer).toContain('85/3')
  expect((await ask('Who has the most runs?')).answer).toContain('Asha Rao on 45')
  expect(cricketReply).not.toHaveBeenCalled()
})
it('separates unrelated topics, unavailable facts and general knowledge', async () => {
  expect((await ask('What is the capital of France?')).evidence.stat).toBe('off_topic')
  expect((await ask('Who will win tomorrow?')).evidence.stat).toBe('unknown')
  vi.mocked(cricketReply).mockResolvedValueOnce({
    kind: 'answer',
    text: 'A slip catches edges behind the batter.',
  })
  expect((await ask('Where does a slip stand?')).answer).toContain('edges')
  vi.mocked(cricketReply).mockResolvedValueOnce({ kind: 'off_topic', text: 'untrusted text' })
  expect((await ask('Bake me a cake')).answer).toContain('outside my topic')
  vi.mocked(cricketReply).mockRejectedValueOnce(Error('quota'))
  expect((await ask('Which cricketer made the most centuries?')).supported).toBe(false)
})
