import { expect, it } from 'vitest'
import { reduce } from './live.ts'
import { initial, prediction, emptyCard } from '../../packages/contracts/index.ts'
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

it('resets cards before a replayed chase even when HTTP is unavailable', () => {
  const start = initial()
  start.score.legalBalls = 119
  const state = {
    ...start,
    ...emptyCard(0),
    balls: [],
    result: null,
    lastSeq: 119,
    serverTime: '',
    nextPredictionTarget: null,
  }
  const { ball, next } = advance(start, 4, 120, '')
  const chase = reduce(state, ball)!
  expect(chase.scorecard[0].player).toBe(11)
  expect(chase.bowling[0].player).toBe(6)
  const replayed = reduce(chase, advance(next, 2, 121, '').ball)!
  expect(replayed.scorecard[0].runs).toBe(2)
  expect(replayed.bowling[0].runs).toBe(2)
  expect(replayed.target).toBe(5)
})
it('keeps newer commentary across an overlapping snapshot and resets over counters', () => {
  const start = initial()
  start.score.legalBalls = 5
  start.index = 5
  const s = {
    ...start,
    ...emptyCard(0),
    lastSeq: 5,
    balls: [],
    result: null,
    serverTime: '',
    nextPredictionTarget: null,
  }
  const next = reduce(s, advance(start, 1, 6, '').ball)!
  expect(next.index).toBe(0)
  expect(next.overRuns).toBe(0)
  const updated = reduce(next, {
    type: 'commentary',
    ballSeq: 6,
    revision: 1,
    commentary: 'One run.',
  })
  expect(reduce(updated, { type: 'snapshot', data: next })?.balls[0].commentary).toBe('One run.')
})
