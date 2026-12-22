import { expect, it } from 'vitest'
import { reduce } from './live.ts'
import { initial, prediction } from '../../packages/contracts/index.ts'
import { advance } from '../../packages/cricket/index.ts'
it('ignores duplicate deliveries and gaps, and applies only newer commentary', () => {
  const state = initial()
  const s = {
    ...state,
    scorecard: [],
    bowling: [],
    lastSeq: 41,
    balls: [],
    result: null,
    serverTime: '',
    nextPredictionTarget: prediction(state),
  }
  const { ball } = advance(s, 4, 42, '')
  expect(reduce(s, { ...ball, seq: 43 })).toBe(s)
  const next = reduce(s, ball)
  expect(next?.lastSeq).toBe(42)
  expect(reduce(next, ball)).toBe(next)
  const edit = { type: 'commentary' as const, ballSeq: 42, revision: 2, commentary: 'Four' }
  expect(
    reduce(reduce(next, edit), { ...edit, revision: 1, commentary: 'Old' })?.balls[0].commentary,
  ).toBe('Four')
})
