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
export function describe(b: Ball) {
  return (
    names[b.bowlerId] +
    ' to ' +
    names[b.strikerId] +
    ', ' +
    (b.wicket
      ? 'bowled!'
      : b.extras
        ? b.kind.replace('_', ' ')
        : b.batRuns === 0
          ? 'no run'
          : b.batRuns + ' run' + (b.batRuns === 1 ? '' : 's'))
  )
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
