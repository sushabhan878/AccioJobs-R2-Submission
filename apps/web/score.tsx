import React, { useEffect, useState } from 'react'
import { Activity, ArrowUp } from 'lucide-react'
import {
  names,
  teams,
  describe,
  phase,
  overs,
  runCount,
  type Ball,
  type Snapshot,
} from '../../packages/contracts/index.ts'
import c from './match.module.css'
function Chip({ b }: { b?: Ball }) {
  return (
    <span className={c.chip} data-kind={b?.kind ?? 'empty'}>
      {!b ? '' : b.wicket ? 'W' : b.extras ? (b.kind === 'wide' ? 'Wd' : 'Nb') : b.batRuns || '•'}
    </span>
  )
}
export function Hero({ s, status }: { s: Snapshot; status: string }) {
  const { score: a, team, target } = s
  const last = s.balls.findLast((b) => b.innings === s.innings)
  const deliveries = s.balls.filter((b) => b.innings === s.innings && b.over === last?.over)
  return (
    <section className={c.hero}>
      <div className={c.stadium}>
        <div className={c.meta}>
          <strong>● {status.toUpperCase()}</strong> T20 <i /> Game {s.gameId} <i /> Innings{' '}
          {s.inningsInGame} · {phase(a.legalBalls)}
          {s.freeHit ? ' · Free hit' : ''}
        </div>
        <h1>
          {teams[team]} <em>vs</em> {teams[1 - team]}
        </h1>
        <div className={c.total} aria-live={status === 'Live' ? 'polite' : 'off'}>
          {a.runs}/{a.wickets}
          <span>
            {a.overs} <small>ov</small>
          </span>
        </div>
        <div className={c.details}>
          <b>{teams[team]} batting</b>
          <i />
          CRR {a.runRate?.toFixed(2) ?? '—'}
          {target && (
            <>
              {' '}
              <i /> Target {target}
            </>
          )}
        </div>
        {target && (
          <div className={c.chase}>
            Need {target - a.runs} from {120 - a.legalBalls} balls · RRR{' '}
            {(((target - a.runs) * 6) / (120 - a.legalBalls)).toFixed(2)}
          </div>
        )}
      </div>
      <div className={c.over}>
        <b>Over {last?.over ?? 1}</b>
        <div>
          {deliveries.map((b) => (
            <Chip b={b} key={b.seq} />
          ))}
          {Array.from({ length: 6 - deliveries.filter((b) => b.legal).length }, (_, i) => (
            <Chip key={'slot' + i} />
          ))}
        </div>
        <span>{runCount(last?.overRuns ?? 0)}</span>
      </div>
    </section>
  )
}
export function Feed({ s }: { s: Snapshot }) {
  const [hold, set] = useState<Ball[]>()
  useEffect(() => {
    const scroll = () => set((old) => (scrollY > 350 ? (old ?? s.balls) : undefined))
    window.addEventListener('scroll', scroll)
    return () => window.removeEventListener('scroll', scroll)
  }, [s])
  const list = [...(hold ?? s.balls)].reverse()
  return (
    <>
      <h2>
        <Activity />
        Ball-by-ball
      </h2>
      {hold && hold.at(-1)?.seq !== s.lastSeq && (
        <button className={c.new} onClick={() => window.scrollTo(0, 220)}>
          <ArrowUp /> New balls
        </button>
      )}
      {!list.length && <p>Waiting for the first ball</p>}
      {list.map((b, i) => (
        <React.Fragment key={b.seq}>
          {i > 0 && b.overEnd && (
            <div className={c.end}>
              End of over {b.over} · {runCount(b.overRuns)} · {b.score.runs}/{b.score.wickets}
            </div>
          )}
          <article>
            <time>
              {b.over - 1}.{b.score.legalBalls - (b.over - 1) * 6 + Number(!b.legal)}
            </time>
            <Chip b={b} />
            <div>
              <b>
                {names[b.bowlerId]} <small>to</small> {names[b.strikerId]}
              </b>
              <p>{b.commentary ?? describe(b)}</p>
            </div>
          </article>
        </React.Fragment>
      ))}
    </>
  )
}
export function Card({ s }: { s: Snapshot }) {
  return (
    <>
      <h2>{teams[s.team]} batting</h2>
      <table>
        <thead>
          <tr>
            {['Batter', 'R', 'B', '4s', '6s'].map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.scorecard.map((p) => (
            <tr key={p.player}>
              <td>
                {names[p.player]} {s.striker === p.player ? '*' : p.out ? ' (b)' : ''}
              </td>
              <td>{p.runs}</td>
              <td>{p.balls}</td>
              <td>{p.fours}</td>
              <td>{p.sixes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Bowling</h2>
      <table>
        <thead>
          <tr>
            <th>Bowler</th>
            <th>Overs</th>
            <th>R</th>
            <th>W</th>
          </tr>
        </thead>
        <tbody>
          {s.bowling.map((p) => (
            <tr key={p.player}>
              <td>{names[p.player]}</td>
              <td>{overs(p.balls)}</td>
              <td>{p.runs}</td>
              <td>{p.wickets}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
