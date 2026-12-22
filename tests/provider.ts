// Test-only preload. Never send any network traffic from the integration API.
import { setTimeout as sleep } from 'node:timers/promises'
globalThis.fetch = async (url, options) => {
  if (String(url) !== 'https://openrouter.ai/api/v1/chat/completions')
    throw Error('Unexpected endpoint')
  const body = JSON.parse(String(options?.body))
  const input = JSON.parse(body.messages[1].content)
  if (input !== 'Nice six!') return new Response(null, { status: 503 })
  await sleep(80)
  return Response.json({ choices: [{ message: { content: JSON.stringify({ choice: 'allow' }) } }] })
}
export {}
