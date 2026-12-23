import { tx } from './index.ts'
import { names, runCount } from '../contracts/index.ts'
export async function matchLeaders() {
  return tx(async (c) => {
    const m = (await c.query("select last_seq,state from matches where id='demo'")).rows[0]
    const leaders = (
      await c.query(
        `select (event->>'strikerId')::int player,sum((event->>'batRuns')::int)::int as runs from balls where match_id='demo' and innings between $1 and $2 and (event->>'legal')::boolean group by player order by runs desc fetch first row with ties`,
        [m.state.gameId * 2 - 1, m.state.innings],
      )
    ).rows
    const asOfSeq = Number(m.last_seq)
    return {
      answer: leaders.length
        ? leaders.map((p) => names[p.player]).join(' and ') +
          ' on ' +
          runCount(leaders[0].runs) +
          ' this match'
        : 'No legal deliveries yet. The match leaderboard will be available after the first legal ball.',
      supported: true,
      asOfSeq,
      innings: m.state.innings,
      evidence: { gameId: m.state.gameId, throughSeq: asOfSeq, stat: 'top' },
    }
  }, true)
}
