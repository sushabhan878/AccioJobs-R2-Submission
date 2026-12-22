import { useEffect, useReducer, useState } from 'react'
import { get, set } from 'idb-keyval'
import { useQueryClient } from '@tanstack/react-query'
import { initial, type Snapshot, type Ball } from '../../packages/contracts/index.ts'
export const path = '/api/matches/demo'
const backend = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
let bearer = ''
export function token(value: string) {
  bearer = value
}
export async function api<T = unknown>(url: string, body?: object): Promise<T> {
  const response = await fetch(backend + url, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
    },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) {
    if (response.status === 401 && bearer) {
      bearer = ''
      window.dispatchEvent(new Event('expired'))
    }
    throw Error(data.error?.message ?? 'Request failed')
  }
  return data
}
type Action =
  | { type: 'snapshot'; data: Snapshot; reset?: boolean }
  | Ball
  | { type: 'commentary'; ballSeq: number; commentary: string; revision: number }
export function reduce(s: Snapshot | undefined, e: Action): Snapshot | undefined {
  if (e.type === 'snapshot') return !s || e.reset || s.lastSeq <= e.data.lastSeq ? e.data : s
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
    : e
  return {
    ...s,
    ...next,
    scorecard: s.scorecard.map((p) =>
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
    bowling: s.bowling.map((p) =>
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
      attempt = 0,
      closed = false,
      cursor = 0,
      generation = 0
    async function refresh(reset = false) {
      const data = await api<Snapshot>(path)
      if (closed) return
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
      const id = ++generation
      ws?.close()
      if (!navigator.onLine) return retry()
      try {
        if (!cursor || attempt >= 2) await refresh(true)
        if (id !== generation || closed) return
        const socket = (ws = new WebSocket(
          (backend || location.origin).replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor,
        ))
        socket.onclose = () => {
          if (id === generation) retry()
        }
        socket.onmessage = ({ data }) => {
          if (id !== generation) return
          const e = JSON.parse(data)
          if (e.type === 'ready') {
            change('Live')
            attempt = 0
            void refresh().catch(() => {})
            void cache.invalidateQueries()
            return
          }
          if (e.type === 'ball') {
            if (e.seq <= cursor) return
            if (e.seq !== cursor + 1) {
              socket.close()
              return
            }
            cursor = e.seq
            dispatch(e)
            if (e.inningsEnd) {
              void refresh().catch(() => {})
              void cache.invalidateQueries()
            }
          } else if (e.type === 'commentary') dispatch(e)
          else void cache.invalidateQueries()
        }
      } catch {
        retry()
      }
    }
    void get<Snapshot>('demo-v1')
      .then((s) => {
        if (s && !closed) {
          dispatch({ type: 'snapshot', data: s })
          cursor = s.lastSeq
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!closed) void connect()
      })
    window.addEventListener('online', connect)
    window.addEventListener('offline', connect)
    return () => {
      closed = true
      ws?.close()
      clearTimeout(timer)
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', connect)
    }
  }, [cache])
  return { state, status }
}
