import { Analyst } from './Analyst'
import { Hero, Feed, Card } from './score'
import type { Auth, Board, ChatMessage, Pick } from '../../packages/contracts/social.ts'
import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  Radio,
  ChartNoAxesColumn,
  Target,
  MessagesSquare,
  Sparkles,
  Trophy,
  UserRound,
  X,
  LockKeyhole,
  Send,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import { api, token, useLive, path } from './live'
import { buckets } from '../../packages/contracts/index.ts'
import c from './match.module.css'
const cache = new QueryClient()
const tabs = ['Live', 'Scorecard', 'Predict', 'Chat']
const icons = [Radio, ChartNoAxesColumn, Target, MessagesSquare]
function MatchStartup({ status }: { status: string }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 5000)
    return () => window.clearTimeout(timer)
  }, [])
  const offline = status === 'Offline'
  return (
    <section className={c.box}>
      <h2>
        <Radio />
        {offline ? 'You’re offline' : 'Connecting to the match…'}
      </h2>
      <p role="status">
        {offline
          ? 'Reconnect to the internet to load the score. We’ll retry automatically.'
          : slow
            ? 'The demo server may be waking up. This can take about a minute. The score will appear automatically.'
            : 'Loading the latest score and ball-by-ball updates.'}
      </p>
      {(slow || offline) && <button onClick={() => location.reload()}>Retry</button>}
    </section>
  )
}
function App() {
  const { state: s, status } = useLive(),
    live = status === 'Live'
  const [cooldown, setCooldown] = useState(0)
  useEffect(() => {
    if (cooldown) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [cooldown])
  const [tab, select] = useState(0),
    [modal, open] = useState(''),
    [name, login] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [draft, write] = useState(''),
    [analyst, setAnalyst] = useState(false),
    [choice, pick] = useState(''),
    [intent, save] = useState('')
  const requestId = useRef<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const target = s?.nextPredictionTarget,
    key = target?.innings + '-' + target?.over
  const board = useQuery({
    queryKey: ['board', s?.gameId, name],
    queryFn: () => api<Board>(path + '/leaderboard'),
    enabled: live,
  })
  const mine = useQuery({
    queryKey: ['picks', s?.gameId, name],
    queryFn: () => api<{ predictions: Pick[] }>(path + '/predictions/me'),
    enabled: live && !!name,
  })
  const chat = useQuery({
    queryKey: ['chat'],
    queryFn: () => api<{ messages: ChatMessage[] }>(path + '/chat'),
    enabled: live && tab === 3,
  })
  const picks = mine.data?.predictions ?? [],
    current = picks.find((p) => p.innings === target?.innings && p.over === target?.over)
  useEffect(() => {
    if (modal) dialog.current?.showModal()
    else dialog.current?.close()
    warn('')
  }, [modal])
  useEffect(() => {
    function expired() {
      login('')
      requestId.current = null
      write('')
      pick('')
      setCooldown(0)
      cache.clear()
      open('Sign in')
    }
    window.addEventListener('expired', expired)
    return () => window.removeEventListener('expired', expired)
  }, [])
  async function run(fn: () => Promise<void>) {
    warn('')
    wait(true)
    try {
      await fn()
    } catch (e) {
      if ((e as Error).message.includes('ten seconds')) setCooldown(10)
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const auth = modal === 'Sign in' || modal === 'Create account'
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    void run(async () => {
      if (auth) {
        const data = await api<Auth>(
          '/api/auth/' + (modal === 'Sign in' ? 'login' : 'signup'),
          fields,
        )
        token(data.token)
        login(data.user.id)
        open('')
        return
      }

      if (!name) {
        open('Sign in')
        return
      }
      requestId.current ??= crypto.randomUUID()
      await api(path + '/chat', { text: draft }, requestId.current)
      requestId.current = null
      write('')
      await chat.refetch()
    })
  }
  const predict = (
    <section className={c.box}>
      <h2>
        <Target />
        Predict the next over
      </h2>
      {target ? (
        <>
          <p>
            Innings {target.innings} · Over {target.over}
          </p>
          <h3>How many runs will they score?</h3>
          <div className={c.buckets}>
            {buckets.map((x) => (
              <button
                key={x}
                aria-pressed={(current?.bucket ?? (intent === key ? choice : '')) === x}
                disabled={
                  !live || !!current || busy || (!!name && (mine.isPending || mine.isError))
                }
                onClick={() => {
                  save(key)
                  pick(x)
                  if (!name) open('Sign in')
                }}
              >
                {x.replace('-', '–')}
              </button>
            ))}
          </div>
          {name && mine.isError ? (
            <button onClick={() => mine.refetch()}>Retry loading predictions</button>
          ) : current ? (
            <p>✓ Saved · {current.bucket} runs</p>
          ) : choice && intent === key && name ? (
            <button
              className={c.primary}
              disabled={!live || busy || mine.isPending}
              onClick={() =>
                run(async () => {
                  try {
                    await api(path + '/predictions', { ...target, bucket: choice })
                    pick('')
                  } finally {
                    await mine.refetch()
                  }
                })
              }
            >
              Confirm {choice} runs
            </button>
          ) : (
            <p className={c.lock}>
              <LockKeyhole size={15} />{' '}
              {choice && intent !== key
                ? 'Window changed. Choose again.'
                : 'Locks on the first delivery'}
            </p>
          )}
        </>
      ) : (
        <p>Predictions reopen next innings.</p>
      )}
      <div className={c.rules}>Exact +10 pts · Adjacent +3 · Other 0</div>
      {picks.slice(0, 3).map((p) => (
        <p key={p.innings + '-' + p.over}>
          Over {p.over} · {p.bucket} runs · {p.points === null ? p.status : '+' + p.points + ' pts'}
        </p>
      ))}
    </section>
  )
  const leaders = (
    <section className={c.box}>
      <h2>
        <Trophy />
        Leaderboard
      </h2>
      {board.data?.me && (
        <p>
          You · #{board.data.me.rank} · {board.data.me.points} pts
        </p>
      )}
      {board.isError ? (
        <button onClick={() => board.refetch()}>Retry standings</button>
      ) : board.data?.leaderboard.length ? (
        board.data.leaderboard.map((r) => (
          <div key={r.userId} className={c.rank}>
            #{r.rank} {r.name}
            <b>{r.points} pts</b>
          </div>
        ))
      ) : (
        <p>No points yet. Make the first prediction to get on the board.</p>
      )}
    </section>
  )
  return (
    <>
      <header>
        <div>
          <a href="/matches/demo" className={c.logo}>
            <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="17" fill="#008463" />
              <path
                d="M5 6Q27 13 30 30 M2 10Q22 16 26 34"
                stroke="white"
                fill="none"
                strokeWidth="2"
                strokeDasharray="4 2"
              />
            </svg>
            Krikbuzz<span>Live</span>
          </a>
          <button
            disabled={busy || !live}
            onClick={() =>
              name
                ? run(async () => {
                    await api('/api/auth/logout', {})
                    token('')
                    requestId.current = null
                    setCooldown(0)
                    write('')
                    pick('')
                    login('')
                    cache.clear()
                  })
                : open('Sign in')
            }
          >
            <UserRound />
            {name ? 'Sign out' : 'Sign in'}
          </button>
        </div>
      </header>
      <main>
        <div className={c.notice}>
          <Radio /> Simulated live match
        </div>
        {!s ? (
          <MatchStartup status={status} />
        ) : (
          <>
            {!live && (
              <p role="status">
                {status} · Last updated {new Date(s.serverTime).toLocaleTimeString()}
              </p>
            )}
            <Hero s={s} status={status} />
            {s.result && <p>Previous game · {s.result}</p>}
            <div className={c.sticky}>
              <b>
                {s.team ? 'VV' : 'CF'} {s.score.runs}/{s.score.wickets} ({s.score.overs})
              </b>
              <nav>
                {tabs.map((t, i) => {
                  const Icon = icons[i]
                  return (
                    <button
                      key={t}
                      aria-pressed={tab === i}
                      onClick={() => {
                        select(i)
                        warn('')
                      }}
                    >
                      <Icon />
                      {t}
                    </button>
                  )
                })}
              </nav>
            </div>
            {error && !modal && <p role="alert">{error}</p>}
            <div className={c.layout}>
              {tab === 2 ? (
                <div>{predict}</div>
              ) : (
                <section className={c.box}>
                  {tab === 0 ? (
                    <Feed s={s} />
                  ) : tab === 1 ? (
                    <Card s={s} />
                  ) : (
                    <>
                      <h2>
                        <MessagesSquare />
                        Match chat
                      </h2>
                      <form onSubmit={submit}>
                        <textarea
                          aria-label="Message"
                          required
                          maxLength={280}
                          value={draft}
                          disabled={busy}
                          onChange={(e) => {
                            requestId.current = null
                            write(e.target.value)
                          }}
                          placeholder="Join the conversation…"
                        />
                        <small>
                          {draft.length}/280 · Messages may be sent to OpenRouter for moderation.
                          Avoid personal details.
                        </small>
                        <button className={c.primary} disabled={busy || !live || !!cooldown}>
                          <Send />
                          {cooldown
                            ? 'Retry in ' + cooldown + 's'
                            : busy
                              ? 'Checking…'
                              : name
                                ? 'Send'
                                : 'Sign in to chat'}
                        </button>
                      </form>
                      {chat.isError ? (
                        <button onClick={() => chat.refetch()}>Retry chat</button>
                      ) : chat.data?.messages.length ? (
                        [...chat.data.messages].reverse().map((m) => (
                          <p key={m.id}>
                            <b>{m.name}</b> {m.text}
                          </p>
                        ))
                      ) : (
                        <p>No messages yet.</p>
                      )}
                    </>
                  )}
                </section>
              )}
              <aside>
                {tab !== 2 && predict}
                {leaders}
              </aside>
            </div>
            <button className={c.ask} onClick={() => setAnalyst(true)}>
              <Sparkles />
              Ask Krikbuzz
            </button>
          </>
        )}
      </main>
      <Analyst
        open={analyst}
        close={() => setAnalyst(false)}
        live={live}
        score={s ? s.score.runs + '/' + s.score.wickets + ' · ' + s.score.overs + ' ov' : ''}
      />
      <dialog ref={dialog} onCancel={() => open('')} aria-label={modal}>
        <button className={c.close} aria-label="Close" onClick={() => open('')}>
          <X />
        </button>
        <h2>{modal}</h2>
        <form key={modal} onSubmit={submit}>
          {modal === 'Create account' && (
            <label>
              Display name
              <input required name="name" minLength={2} maxLength={40} />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={128}
              placeholder="At least 12 characters"
            />
          </label>
          {error && auth && <p role="alert">{error}</p>}
          <button disabled={busy || !live} className={c.primary}>
            {busy ? 'Please wait…' : modal}
          </button>
        </form>
        {auth && (
          <button onClick={() => open(modal === 'Sign in' ? 'Create account' : 'Sign in')}>
            {modal === 'Sign in' ? 'Create account' : 'Sign in'}
          </button>
        )}
      </dialog>
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={cache}>
    <App />
  </QueryClientProvider>,
)
