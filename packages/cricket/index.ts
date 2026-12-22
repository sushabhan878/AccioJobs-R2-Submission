import {
  initial,
  score,
  prediction,
  buckets,
  teams,
  type Ball,
  type State,
  type Outcome,
  type Bucket,
} from '../contracts/index.ts'
export const bucket = (n: number) => buckets[n <= 5 ? 0 : n <= 10 ? 1 : 2]
export const points = (a: Bucket, b: Bucket) =>
  [10, 3, 0][Math.abs(buckets.indexOf(a) - buckets.indexOf(b))]
export function draw(s: State, seed: number) {
  let rng = seed
  for (;;) {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0
    const r = rng % 100
    const outcome: Outcome =
      r < 29
        ? 0
        : r < 62
          ? 1
          : r < 73
            ? 2
            : r < 75
              ? 3
              : r < 86
                ? 4
                : r < 91
                  ? 6
                  : r < 96
                    ? 'wicket'
                    : r < 99
                      ? 'wide'
                      : 'no_ball'
    if (
      (outcome === 'wicket' && s.freeHit) ||
      (s.extraStreak >= 2 && (outcome === 'wide' || outcome === 'no_ball'))
    )
      continue
    return { rng, outcome }
  }
}
export function advance(s: State, o: Outcome, seq: number, occurredAt: string) {
  if (!Number.isSafeInteger(seq)) throw Error('unsafe sequence')
  const legal = o !== 'wide' && o !== 'no_ball',
    extras = +!legal,
    wicket = o === 'wicket',
    batRuns = typeof o === 'number' ? o : 0
  if ((wicket && s.freeHit) || (!legal && s.extraStreak >= 2)) throw Error('invalid outcome')
  const over = Math.floor(s.score.legalBalls / 6) + 1
  const sc = score(
    s.score.runs + batRuns + extras,
    s.score.wickets + Number(wicket),
    s.score.legalBalls + Number(legal),
  )
  const overEnd = legal && sc.legalBalls % 6 === 0,
    won = s.target !== null && sc.runs >= s.target
  const inningsEnd = won || sc.wickets === 10 || sc.legalBalls === 120
  const result =
    inningsEnd && s.target !== null
      ? won
        ? teams[s.team] + ' won by ' + (10 - sc.wickets) + ' wickets'
        : sc.runs === s.target - 1
          ? 'Match tied'
          : teams[1 - s.team] + ' won by ' + (s.target - 1 - sc.runs) + ' runs'
      : null
  const overRuns = s.overRuns + batRuns + extras
  const after = {
    ...s,
    score: sc,
    overRuns,
    index: s.index + 1,
    extraStreak: legal ? 0 : s.extraStreak + 1,
    freeHit: !legal && (s.freeHit || o === 'no_ball'),
  }
  if (wicket && !inningsEnd) after.striker = s.team * 11 + 1 + sc.wickets
  if (Boolean(batRuns % 2) !== overEnd)
    [after.striker, after.partner] = [after.partner, after.striker]
  const next = inningsEnd
    ? initial(s.innings + 1, s.target === null ? sc.runs + 1 : null)
    : overEnd
      ? { ...after, index: 0, overRuns: 0 }
      : after
  const ball: Ball = {
    ...after,
    type: 'ball',
    matchId: 'demo',
    seq,
    over,
    deliveryIndex: s.index + 1,
    kind: typeof o === 'number' ? ['dot', 'single', 'double', 'three', 'four', '', 'six'][o] : o,
    batRuns,
    extras,
    legal,
    wicket,
    strikerId: s.striker,
    nonStrikerId: s.partner,
    bowlerId: (1 - s.team) * 11 + 6 + ((over - 1) % 5),
    occurredAt,
    inningsEnd,
    overEnd,
    result,
    nextPredictionTarget: prediction(next),
  }
  return { ball, next }
}
