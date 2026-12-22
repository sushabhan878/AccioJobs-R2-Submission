import { draw, advance } from '../packages/cricket/index.ts'
import { initial } from '../packages/contracts/index.ts'
import assert from 'node:assert/strict'
const games = 1000
let s = initial(),
  seed = 42,
  balls = 0,
  runs = 0,
  ties = 0,
  chases = 0,
  extras = 0,
  allOut = 0
const byTeam = [0, 0]
while (s.gameId <= games) {
  const d = draw(s, seed)
  seed = d.rng
  const { ball: b, next } = advance(s, d.outcome, ++balls, '')
  extras += b.extras
  if (b.inningsEnd && s.inningsInGame === 1) {
    runs += b.score.runs
    allOut += Number(b.score.wickets === 10)
  }
  if (b.result && b.target) {
    const won = b.score.runs >= b.target
    if (b.score.runs === b.target - 1) ties++
    else byTeam[won ? b.team : 1 - b.team]++
    chases += Number(won)
  }
  s = next
}
console.log({
  games,
  balls,
  firstInningsMean: runs / games,
  ties,
  chases,
  extras,
  firstInningsAllOut: allOut,
  byTeam,
})
assert.equal(byTeam[0] + byTeam[1] + ties, games)
assert(Math.abs(chases / games - 0.5) < 0.08, 'Chase advantage outside fictional league tolerance')
