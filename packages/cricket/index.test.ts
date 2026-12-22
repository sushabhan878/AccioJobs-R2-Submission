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
import { weights } from './simulation.ts'
import { phase, prediction } from '../contracts/index.ts'
it('applies phase, chase pressure, free hits and extra limits to seeded draws', () => {
  expect([0, 35, 36, 89, 90, 119].map(phase)).toEqual([
    'Powerplay',
    'Powerplay',
    'Middle',
    'Middle',
    'Death',
    'Death',
  ])
  const s = initial(2, 170)
  s.score.legalBalls = 100
  s.score.runs = 110
  const urgent = weights(s)
  s.score.runs = 164
  expect(urgent[5]).toBeGreaterThan(weights(s)[5])
  expect(urgent[6]).toBeGreaterThan(weights(s)[6])
  const nb = advance(s, 'no_ball', 1, '').next
  const wide = advance(nb, 'wide', 2, '').next
  expect(wide.freeHit).toBe(true)
  expect(weights(wide).slice(6)).toEqual([0, 0, 0])
  expect(() => advance(wide, 'wicket', 3, '')).toThrow()
  expect(draw(wide, 123)).toEqual(draw(wide, 123))
  expect(prediction(advance(initial(), 'wide', 1, '').next)?.over).toBe(2)
})
it('resumes exactly across a serialized checkpoint and caps every bowler at four overs', () => {
  let state = initial(),
    rng = 1024
  for (let seq = 1; seq <= 1800; seq++) {
    const d = draw(state, rng)
    expect(draw(JSON.parse(JSON.stringify(state)), rng)).toEqual(d)
    rng = d.rng
    state = advance(state, d.outcome, seq, '').next
  }
  const spell = new Map<number, number>()
  state = initial()
  for (let i = 1; i <= 120; i++) {
    const { ball, next } = advance(state, 0, i, '')
    spell.set(ball.bowlerId, (spell.get(ball.bowlerId) ?? 0) + 1)
    state = next
  }
  expect([...spell.values()]).toEqual([24, 24, 24, 24, 24])
})
