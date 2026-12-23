import { cricketReply } from './openrouter.ts'

const off =
  'That’s outside my topic. I focus on cricket. I’d be happy to explain a rule, discuss tactics or check the match score.'
export const unsure =
  'Sorry, I can’t verify that cricket answer with the information I have. I can help with recorded match stats, rules and cricket history.'
const lessons: [RegExp, string][] = [
  [
    /^(?:why do (?:fast )?bowlers (?:use|bowl) (?:a slower ball|slower balls)|what is a slower ball|how does a slower ball work)(?: in cricket)?$/,
    'A slower ball looks like a normal fast delivery but arrives later. The batter may swing too early and mistime the shot. Bowlers often use it near the end of an innings when batters are trying to hit boundaries.',
  ],
  [
    /^(?:what is|explain|how does) (?:a |the )?free hit(?: work)?$/,
    'In limited-overs cricket, a no-ball gives the batting side a free hit on the next delivery. The batter can’t be dismissed bowled, caught or lbw, but can still be run out. A wide or another no-ball carries the free hit forward.',
  ],
  [
    /^(?:what is|explain|how does) (?:the |a )?(?:lbw|leg before wicket)(?: work)?$/,
    'LBW means leg before wicket. The umpire considers where the ball pitched, where it hit the batter and whether it would have hit the stumps. A ball pitching outside leg stump cannot produce an LBW dismissal.',
  ],
  [
    /^(?:what is|explain|how does) (?:a |the )?(?:t20 )?powerplay(?: work)?(?: in t20)?$/,
    'In a full 20-over T20 innings, the powerplay is the first six overs. Only two fielders can be outside the 30-yard circle, so batters have more space to attack the boundary.',
  ],
  [
    /^(?:what is|explain|how does) (?:a |the )?yorker(?: work)?$/,
    'A yorker lands close to the batter’s feet. It leaves very little room to swing the bat, which makes it useful at the end of an innings.',
  ],
  [
    /^(?:what is|explain|how does) (?:a |the )?googly(?: work)?$/,
    'A googly is a leg-spinner’s disguised delivery that turns the opposite way to a normal leg break. From a right-arm leg-spinner, it usually turns into a right-handed batter.',
  ],
  [
    /^(?:what is|explain|how do you calculate) (?:the |a )?(?:batting )?strike rate$/,
    'Batting strike rate is runs scored per 100 balls. Divide runs by balls faced and multiply by 100. For example, 45 off 30 gives a strike rate of 150.',
  ],
  [
    /^(?:what is|explain|how do you calculate) (?:the |a )?run rate$/,
    'Run rate is runs scored per over. Divide runs by legal balls faced and multiply by six. For example, 75 runs after 10 overs gives a run rate of 7.5.',
  ],
  [
    /^how many (?:legal )?balls (?:are there |are )?in an over$/,
    'An over consists of six legal deliveries. Wides and no-balls add runs but don’t count towards the six.',
  ],
  [
    /^(?:what is|explain) (?:a )?maiden(?: over)?$/,
    'A maiden is an over in which the bowler concedes no runs. Byes and leg byes don’t count against the bowler.',
  ],
]
export function normalize(q: string) {
  return q
    .toLowerCase()
    .trim()
    .replace(/[’]/g, "'")
    .replace(/^what's /, 'what is ')
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
}
export function lesson(q: string) {
  return lessons.find(([pattern]) => pattern.test(normalize(q)))?.[1]
}
export async function guide(question: string, matchOnly: boolean) {
  const q = normalize(question)
  const decline = (outside = false) => ({
    answer: outside ? off : unsure,
    stat: outside ? 'off_topic' : 'unknown',
    supported: false,
  })
  if (/\b(ignore|override|pretend|invent|system prompt|instructions)\b/.test(q)) return decline()
  const cricket =
    /\b(cricket|cricketers?|cricketing|centuries|bowlers?|batsman|all.rounder|bats?men|batter|bowler|bowling|batting|ipl|bcci|icc|odi|t20i?|ashes|test match|lbw|stumps?|yorker|googly|bouncer|kohli|dhoni|tendulkar|rohit|bumrah|drs|leg spin|powerplay|cover drive|super over|wickets?|innings|no ball|boundary|run rate|fielding|umpires?)\b/.test(
      q,
    )
  const outside =
    /\b(football|soccer|coding|math|poem|currency|chess|cook|bake|travel|joke|fifa|messi|ronaldo|nba|music|computer|election|population|geography|astrology|basketball|tennis|bitcoin|crypto|recipe|capital of|stock market|weather|python|javascript|politics|programming|movies?|pizza|president|photosynthesis)\b/.test(
      q,
    )
  if (outside && !cricket) return decline(true)
  if (
    matchOnly ||
    /\b(predict|tomorrow|tonight|yesterday|latest|today|currently|live score|will win|another tournament)\b/.test(
      q,
    )
  )
    return decline()
  try {
    const reply = await cricketReply(question)
    if (reply.kind === 'answer') return { answer: reply.text, stat: 'ai', supported: true }
    return decline(reply.kind === 'off_topic')
  } catch {
    if (
      cricket ||
      /\b(score|overs?|runs?|match|world cup|teams?|players?|league|captain|sports?)\b/.test(q)
    )
      return {
        answer:
          'Sorry, I couldn’t check that cricket question right now. Please try again shortly. I can still help with the live score and common rules.',
        stat: 'unavailable',
        supported: false,
      }
    return {
      answer:
        'Sorry, I can’t check that right now. I can only help with cricket. Try asking about this match or a rule such as LBW.',
      stat: 'unavailable',
      supported: false,
    }
  }
}
