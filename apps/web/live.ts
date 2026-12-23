import { useEffect, useReducer, useState } from 'react'
import { get, set } from 'idb-keyval'
import { useQueryClient } from '@tanstack/react-query'
import { emptyCard, initial, type Snapshot, type Ball } from '../../packages/contracts/index.ts'
export const path = '/api/matches/demo'
const backend = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
let bearer = ''
export function token(value: string) {
  bearer = value
}
export async function api<T = unknown>(url: string, body?: object, requestId?: string): Promise<T> {
  const session = bearer
  const response = await fetch(backend + url, {
    signal: AbortSignal.timeout(url === path ? 75000 : 25000),
    method: body ? 'POST' : 'GET',
    headers: {
      ...(requestId ? { 'Idempotency-Key': requestId } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
    },
    body: JSON.stringify(body),
  }).catch(() => {
    throw Error('Connection interrupted. Check your connection and try again.')
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && session && session === bearer) {
      bearer = ''
      window.dispatchEvent(new Event('expired'))
    }
    if (response.status === 429 && data?.error?.code !== 'COOLDOWN')
      throw Error('Too many requests. Please wait a minute and try again.')
    throw Error(data?.error?.message ?? 'Service temporarily unavailable. Please try again.')
  }
  if (data === null) throw Error('The server returned an invalid response. Please try again.')
  return data
}
type Action =
  | { type: 'snapshot'; data: Snapshot; reset?: boolean }
  | Ball
  | { type: 'commentary'; ballSeq: number; commentary: string; revision: number }
export function reduce(s: Snapshot | undefined, e: Action): Snapshot | undefined {
  if (e.type === 'snapshot') {
    if (!s || e.reset) return e.data
    if (s.lastSeq > e.data.lastSeq) return s
    const recent = new Map(s.balls.map((b) => [b.seq, b]))
    return {
      ...e.data,
      balls: e.data.balls.map((b) => {
        const old = recent.get(b.seq)
        return old && (old.revision ?? 0) > (b.revision ?? 0) ? old : b
      }),
    }
  }

  if (!s) return
  if (e.type === 'commentary')
    return {
      ...s,
      balls: s.balls.map((b) =>
        b.seq === e.ballSeq && (b.revision ?? 0) < e.revision
          ? { ...b, commentary: e.commentary, revision: e.revision }
          : b,
      ),
    }
  if (e.seq !== s.lastSeq + 1) return s
  const next = e.inningsEnd
    ? initial(e.innings + 1, e.target === null ? e.score.runs + 1 : null)
    : {
        innings: e.innings,
        gameId: e.gameId,
        inningsInGame: e.inningsInGame,
        team: e.team,
        target: e.target,
        score: e.score,
        striker: e.striker,
        partner: e.partner,
        freeHit: e.freeHit,
        extraStreak: e.extraStreak,
        index: e.overEnd ? 0 : e.index,
        overRuns: e.overEnd ? 0 : e.overRuns,
      }
  const empty = e.inningsEnd ? emptyCard(next.team) : undefined
  return {
    ...s,
    ...next,
    scorecard:
      empty?.scorecard ??
      s.scorecard.map((p) =>
        p.player === e.strikerId
          ? {
              ...p,
              balls: p.balls + Number(e.legal),
              runs: p.runs + e.batRuns,
              out: e.wicket,
              fours: p.fours + Number(e.batRuns === 4),
              sixes: p.sixes + Number(e.batRuns === 6),
            }
          : p,
      ),
    bowling:
      empty?.bowling ??
      s.bowling.map((p) =>
        p.player === e.bowlerId
          ? {
              ...p,
              balls: p.balls + Number(e.legal),
              runs: p.runs + e.batRuns + e.extras,
              wickets: p.wickets + Number(e.wicket),
            }
          : p,
      ),
    result: e.result ?? s.result,
    serverTime: e.occurredAt,
    lastSeq: e.seq,
    balls: [...s.balls.slice(-29), e],
    nextPredictionTarget: e.nextPredictionTarget,
  }
}
export function useLive() {
  const [state, dispatch] = useReducer(reduce, undefined),
    [status, change] = useState('Connecting'),
    cache = useQueryClient()
  useEffect(() => {
    if (state) void set('demo-v1', state).catch(() => {})
  }, [state])
  useEffect(() => {
    let ws: WebSocket | undefined,
      timer: number,
      watchdog: number,
      attempt = 0,
      closed = false,
      cursor = 0,
      generation = 0
    async function refresh(id: number, reset = false) {
      const data = await api<Snapshot>(path)
      if (closed || generation !== id) return
      if (reset || data.lastSeq >= cursor) {
        cursor = data.lastSeq
        dispatch({ type: 'snapshot', data, reset })
      }
    }
    function retry() {
      if (closed) return
      change(navigator.onLine ? 'Reconnecting' : 'Offline')
      clearTimeout(timer)
      timer = window.setTimeout(
        connect,
        Math.min(15000, 250 * 2 ** attempt++ * (1 + Math.random())),
      )
    }
    async function connect() {
      clearTimeout(timer)
      clearTimeout(watchdog)
      const id = ++generation
      ws?.close()
      if (!navigator.onLine) return retry()
      try {
        if (!cursor || attempt >= 2) await refresh(id, true)
        if (id !== generation || closed) return
        const socket = (ws = new WebSocket(
          (backend || location.origin).replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor,
        ))
        const disconnect = () => {
          if (id === generation) {
            generation++
            clearTimeout(watchdog)
            socket.close()
            retry()
          }
        }
        socket.onclose = disconnect
        // A half-open connection can stop receiving deliveries without firing close.
        function watch(ms: number) {
          clearTimeout(watchdog)
          watchdog = window.setTimeout(disconnect, ms)
        }
        watch(20000)
        socket.onmessage = ({ data }) => {
          if (id !== generation) return
          const e = JSON.parse(data)
          if (e.type === 'ready') {
            watch(12000)
            change('Live')
            attempt = 0
            void refresh(id).catch(() => {})
            void cache.invalidateQueries()
            return
          }
          if (e.type === 'ball') {
            if (e.seq <= cursor) return
            if (e.seq !== cursor + 1) {
              disconnect()
              return
            }
            watch(12000)
            cursor = e.seq
            dispatch(e)
            if (e.inningsEnd) {
              void refresh(id).catch(() => {})
              void cache.invalidateQueries()
            }
          } else if (e.type === 'commentary') dispatch(e)
          else if (e.type === 'chat') void cache.invalidateQueries({ queryKey: ['chat'] })
          else if (e.type === 'leaderboard') {
            void cache.invalidateQueries({ queryKey: ['board'] })
            void cache.invalidateQueries({ queryKey: ['picks'] })
          }
        }
      } catch {
        if (id === generation) retry()
      }
    }
    void get<Snapshot>('demo-v1')
      .then((s) => {
        if (s && !closed && generation === 0) {
          dispatch({ type: 'snapshot', data: s })
          cursor = s.lastSeq
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!closed && generation === 0) void connect()
      })
    window.addEventListener('online', connect)
    window.addEventListener('offline', connect)
    return () => {
      closed = true
      generation++
      ws?.close()
      clearTimeout(timer)
      clearTimeout(watchdog)
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', connect)
    }
  }, [cache])
  return { state, status }
}
