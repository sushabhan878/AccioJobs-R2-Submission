import { expect, it } from 'vitest'
import { advance, points, bucket, draw } from './index.ts'
import { initial, buckets } from '../contracts/index.ts'
it('golden over', () => {
  let s = initial()
  const events = (['wide', 1, 4, 'no_ball', 0, 'wicket', 2, 0] as const).map((o, i) => {
    const { ball, next } = advance(s, o, i + 1, '')
    s = next
    return ball
  })
  expect(events.map((e) => e.strikerId)).toEqual([0, 0, 1, 1, 1, 1, 2, 2])
  expect(events.map((e) => e.freeHit)).toEqual([
    false,
    false,
    false,
    true,
    false,
    false,
    false,
    false,
  ])
  expect(s.score).toEqual({ runs: 9, wickets: 1, legalBalls: 6, overs: '1.0', runRate: 9 })
  expect(bucket(events[7].overRuns)).toBe('6-10')
  expect(advance(s, 1, 9, '').ball.bowlerId).toBe(18)
})
it('settlement boundaries', () => {
  expect([0, 5, 6, 10, 11].map(bucket)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+'])
  expect(buckets.flatMap((a) => buckets.map((b) => points(a, b)))).toEqual([
    10, 3, 0, 3, 10, 3, 0, 3, 10,
  ])
})
it('cycles games and reconstructs totals', () => {
  let s = initial(),
    seed = 1,
    total = 0,
    legal = 0
  for (let i = 1; i <= 4000; i++) {
    const d = draw(s, seed)
    seed = d.rng
    const { ball: b, next } = advance(s, d.outcome, i, '')
    total += b.batRuns + b.extras
    legal += Number(b.legal)
    expect(b.score.runs).toBe(total)
    expect(b.score.legalBalls).toBe(legal)
    if (b.inningsEnd) {
      total = legal = 0
      expect(next.innings).toBe(s.innings + 1)
    }
    s = next
  }
  expect(s.gameId).toBeGreaterThan(10)
})
it('ends on an extra and ties on a final dot', () => {
  const chase = initial(2, 1)
  expect(advance(chase, 'wide', 1, '').next.gameId).toBe(2)
  chase.score.legalBalls = 119
  expect(advance(chase, 0, 1, '').ball.result).toBe('Match tied')
  expect(advance(chase, 1, 1, '').ball.result).toContain('won')
  chase.score.wickets = 9
  expect(advance(chase, 'wicket', 1, '').ball.overEnd).toBe(true)
})
