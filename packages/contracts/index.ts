export const teams = ['Coastal Falcons', 'Valley Vipers']
export const names = [
  'Asha Rao',
  'Mira Das',
  'Nila Ray',
  'Zoya Sen',
  'Tara Dev',
  'Pia Gill',
  'Dia Shah',
  'Kira Pal',
  'Ira Roy',
  'Lea Ali',
  'Riya Basu',
  'Avi Dutt',
  'Sam Kaur',
  'Ayan Ghosh',
  'Veer Jain',
  'Ravi Malik',
  'Hari Kapoor',
  'Om Patel',
  'Dev Joshi',
  'Rohit Rana',
  'Jay Lal',
  'Sid Nair',
]
export const buckets = ['0-5', '6-10', '11+'] as const
export type Bucket = (typeof buckets)[number]
export type Outcome = 0 | 1 | 2 | 3 | 4 | 6 | 'wide' | 'no_ball' | 'wicket'
export const overs = (n: number) => Math.floor(n / 6) + '.' + (n % 6)
export const runCount = (n: number) => n + (n === 1 ? ' run' : ' runs')
export const wicketCount = (n: number) => n + (n === 1 ? ' wicket' : ' wickets')
export function score(runs = 0, wickets = 0, legalBalls = 0) {
  return {
    runs,
    wickets,
    legalBalls,
    overs: overs(legalBalls),
    runRate: legalBalls ? Number(((6 * runs) / legalBalls).toFixed(2)) : null,
  }
}
export function initial(innings = 1, target: number | null = null) {
  const gameId = Math.ceil(innings / 2),
    team = (gameId - 1 + ((innings - 1) % 2)) % 2
  return {
    innings,
    gameId,
    inningsInGame: innings % 2 ? 1 : 2,
    team,
    target,
    score: score(),
    striker: team * 11,
    partner: team * 11 + 1,
    freeHit: false,
    extraStreak: 0,
    overRuns: 0,
    index: 0,
  }
}
export type State = ReturnType<typeof initial>
export function prediction(s: State) {
  const over = Math.floor(s.score.legalBalls / 6) + 1 + Number(s.index > 0)
  return over > 20 ? null : { innings: s.innings, over }
}
export interface Ball extends State {
  type: 'ball'
  matchId: string
  seq: number
  over: number
  deliveryIndex: number
  kind: string
  batRuns: number
  extras: number
  legal: boolean
  wicket: boolean
  strikerId: number
  nonStrikerId: number
  bowlerId: number
  occurredAt: string
  inningsEnd: boolean
  overEnd: boolean
  result: string | null
  nextPredictionTarget: ReturnType<typeof prediction>
  commentary?: string
  revision?: number
}
export function phase(balls: number) {
  return balls < 36 ? 'Powerplay' : balls < 90 ? 'Middle' : 'Death'
}
export function describe(b: Ball) {
  const who = names[b.strikerId]
  const line = b.wicket
    ? names[b.bowlerId] + ' bowls ' + who + '!'
    : b.extras
      ? b.kind === 'wide'
        ? 'Wide. One extra.'
        : 'No-ball. One extra.'
      : b.batRuns === 6
        ? who + ' clears the rope for six!'
        : b.batRuns === 4
          ? 'Four! ' + who + ' finds the boundary.'
          : b.batRuns === 0
            ? 'Dot ball from ' + names[b.bowlerId] + '.'
            : who + ' takes ' + b.batRuns + (b.batRuns === 1 ? ' run.' : ' runs.')
  if (b.result) return line + ' ' + b.result
  if (b.inningsEnd) return line + ' Target set at ' + (b.score.runs + 1) + '.'
  if (b.freeHit) return line + ' Free hit next.'
  if (b.overEnd) return line + ' ' + b.overRuns + ' from the over.'
  if (b.target && b.score.legalBalls >= 108)
    return (
      line + ' ' + (b.target - b.score.runs) + ' needed from ' + (120 - b.score.legalBalls) + '.'
    )
  return line
}
export function emptyCard(team: number) {
  return {
    scorecard: Array.from({ length: 11 }, (_, i) => ({
      player: team * 11 + i,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    })),
    bowling: Array.from({ length: 5 }, (_, i) => ({
      player: (1 - team) * 11 + 6 + i,
      balls: 0,
      runs: 0,
      wickets: 0,
    })),
  }
}
export interface Snapshot extends State {
  lastSeq: number
  balls: Ball[]
  serverTime: string
  result: string | null
  nextPredictionTarget: ReturnType<typeof prediction>
  scorecard: {
    player: number
    runs: number
    balls: number
    fours: number
    sixes: number
    out: boolean
  }[]
  bowling: { player: number; runs: number; balls: number; wickets: number }[]
}
