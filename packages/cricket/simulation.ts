import type { State, Outcome } from '../contracts/index.ts'
import { phase } from '../contracts/index.ts'
// Relative weights for this fictional league, not historical win probabilities.
const outcomes: Outcome[] = [0, 1, 2, 3, 4, 6, 'wicket', 'wide', 'no_ball']
const base = {
  Powerplay: [34, 29, 8, 1, 15, 5, 4, 3, 1],
  Middle: [29, 36, 12, 1, 10, 4, 4, 3, 1],
  Death: [23, 29, 12, 1, 14, 10, 7, 3, 1],
}
export function weights(s: State) {
  const balls = s.score.legalBalls
  const w = [...base[phase(balls)]]
  const slot = s.striker % 11
  const bowler = Math.floor(balls / 6) % 5
  const tail = slot >= 7
  // Chase pressure is bounded to preserve a chance of defensive shots.
  const required =
    s.target === null ? 0 : (6 * (s.target - s.score.runs)) / Math.max(1, 120 - balls)
  // Compare required pace to the scoring potential of the remaining phases.
  const remaining = 120 - balls
  const closing = Math.min(30, remaining)
  const par = (closing * 10.8 + (remaining - closing) * 8.6) / Math.max(1, remaining)
  const urgency = s.target === null ? 0 : Math.max(-1, Math.min(2, (required - par) / 4))
  const attack = urgency + (slot >= 3 && slot <= 5 ? 0.5 : 0) + (s.freeHit ? 2 : 0)
  w[0] += (tail ? 8 : 0) - 2 * attack + (bowler === 0 ? 2 : 0)
  w[1] += (bowler === 2 ? 3 : 0) - 2 * attack
  w[4] += 2 * attack + (slot < 3 ? 1 : 0) - (tail ? 4 : 0)
  w[5] += 2 * attack - (tail ? 1 : 0)
  w[6] = s.freeHit ? 0 : w[6] + attack + (tail ? 3 : 0) + (bowler === 0 || bowler === 4 ? 0.5 : 0)
  if (s.extraStreak >= 2) w[7] = w[8] = 0
  return w
}
export function draw(s: State, seed: number) {
  const rng = (Math.imul(1664525, seed) + 1013904223) >>> 0
  const w = weights(s)
  let roll = (rng / 4294967296) * w.reduce((a, b) => a + b, 0)
  for (const [i, weight] of w.entries()) {
    roll -= weight
    if (roll < 0) return { rng, outcome: outcomes[i] }
  }
  throw Error('Invalid simulation weights')
}
