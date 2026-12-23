import { useEffect, useRef, useState } from 'react'
import {
  Sparkles,
  X,
  ArrowUp,
  ChartColumn,
  BookOpen,
  Target,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react'
import type { Answer } from '../../packages/contracts/social'
import { api, path } from './live'
import c from './analyst.module.css'

const starters = [
  { icon: ChartColumn, label: 'Match stats', text: 'Who is the top scorer?' },
  { icon: BookOpen, label: 'Cricket rules', text: 'How does a free hit work?' },
  { icon: Target, label: 'Bowling', text: 'What is a yorker?' },
]
type Turn = { question: string; reply?: Answer; error?: string }
function source(reply: Answer) {
  const kind = reply.evidence?.stat
  if (!reply.supported) return 'Krikbuzz'
  if (kind === 'guide') return 'Cricket guide'
  if (kind === 'ai') return 'AI answer · Check important details'
  return 'Match data · Through ball #' + reply.asOfSeq
}
export function Analyst({
  open,
  close,
  live,
  score,
}: {
  open: boolean
  close: () => void
  live: boolean
  score: string
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    log = useRef<HTMLDivElement>(null)
  const [draft, set] = useState(''),
    [turns, update] = useState<Turn[]>([]),
    [busy, wait] = useState(false)
  useEffect(() => {
    if (open) {
      dialog.current?.showModal()
      input.current?.focus()
    } else dialog.current?.close()
  }, [open])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, turns])
  async function send() {
    const question = draft.trim()
    if (!question || busy) return
    const history = turns.slice(-29)
    update([...history, { question }])
    set('')
    wait(true)
    try {
      const reply = await api<Answer>(path + '/ask', { question })
      update([...history, { question, reply }])
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : 'Please try again in a moment.'
      update([...history, { question, error }])
    } finally {
      wait(false)
    }
  }
  return (
    <dialog ref={dialog} className={c.panel} aria-label="Ask Krikbuzz" onCancel={close}>
      <div className={c.head}>
        <span className={c.mark}>
          <Sparkles />
        </span>
        <div>
          <strong>Ask Krikbuzz</strong>
          <small>Cricket assistant</small>
        </div>
        <div className={c.actions}>
          {!!turns.length && (
            <button
              aria-label="Clear conversation"
              title="Clear conversation"
              disabled={busy}
              onClick={() => {
                update([])
                set('')
                input.current?.focus()
              }}
            >
              <RotateCcw />
            </button>
          )}
          <button aria-label="Close assistant" onClick={close}>
            <X />
          </button>
        </div>
      </div>
      <div className={c.strip}>
        <span>{live ? '●  LIVE' : '○  RECONNECTING'}</span> {score}
      </div>
      <div className={c.log} ref={log} role="log" aria-label="Conversation">
        {!turns.length ? (
          <div className={c.welcome}>
            <h2>What would you like to know?</h2>
            <p>Ask about this match, a player, cricket history or how the game works.</p>
            {starters.map(({ icon: Icon, label, text }) => (
              <button
                key={text}
                onClick={() => {
                  set(text)
                  input.current?.focus()
                }}
              >
                <Icon />
                <span>
                  <small>{label}</small>
                  {text}
                </span>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        ) : (
          turns.map(({ question, reply, error }, i) => (
            <div key={i} className={c.turn}>
              <div className={c.question}>{question}</div>
              <div className={c.reply}>
                <Sparkles />
                <div>
                  <small>{reply ? source(reply) : 'Krikbuzz'}</small>
                  {error ? (
                    <>
                      <span>{error}</span>
                      <button
                        onClick={() => {
                          set(question)
                          input.current?.focus()
                        }}
                      >
                        Edit and retry
                      </button>
                    </>
                  ) : reply ? (
                    reply.answer
                  ) : (
                    <span className={c.loading}>Checking your question…</span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
      <form
        className={c.compose}
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <div>
          <textarea
            ref={input}
            rows={2}
            aria-label="Question"
            placeholder="Ask anything about cricket…"
            value={draft}
            maxLength={300}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <button disabled={busy || !draft.trim()} aria-label="Ask">
            <ArrowUp />
          </button>
        </div>
        <small>
          Questions may go to OpenRouter. Avoid personal details. <span>{draft.length}/300</span>
        </small>
      </form>
    </dialog>
  )
}
