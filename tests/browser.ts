import { chromium } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  page.setDefaultTimeout(8000)
  if (process.env.SLOW_START) {
    await page.route(
      '**/api/matches/demo',
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 5500))
        await route.continue()
      },
      { times: 1 },
    )
  }
  await page.goto((process.env.WEB_URL ?? 'http://localhost:5174') + '/matches/demo')
  if (process.env.SLOW_START) await page.getByText(/server may be waking/).waitFor()
  await page.locator('main').getByText('● LIVE').waitFor()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(200)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (width === 1440 || width === 390)
      await page.screenshot({ path: 'test-results/' + width + '.png' })
    console.log(width, 'passed')
  }
  await page.getByText('Scorecard').click()
  await page.getByRole('heading', { name: 'Bowling' }).waitFor()
  await page.getByText('Predict', { exact: true }).click()
  await page.getByText('Chat', { exact: true }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask Krikbuzz' }).click()
  await page.getByText('Who is the top scorer?').click()
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await page.getByText(/Through ball/).waitFor()
  for (const [question, expected] of [
    ['How does a free hit work?', /a no-ball gives/i],
    ['Who will win tomorrow?', /can’t verify/],
    ['What is the capital of France?', /outside my topic/],
  ] as const) {
    await page.getByLabel('Question', { exact: true }).fill(question)
    await page.getByLabel('Question', { exact: true }).press('Enter')
    await page.getByText(expected).waitFor()
  }
  await page.getByText(/Through ball/).waitFor()
  await page.getByRole('button', { name: 'Clear conversation' }).click()
  await page.getByText('Who is the top scorer?').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Live', exact: true }).click()
  const results = await new AxeBuilder({ page }).analyze()
  console.log(results.violations.map((v) => [v.id, v.impact, v.nodes[0].html]))
  assert(!results.violations.some((v) => v.impact === 'critical'))
  if (process.env.OFFLINE) {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await context.setOffline(true)
    await page.reload()
    await page.getByText(/Offline · Last updated/).waitFor()
    await page.getByText('Scorecard').click()
    await page.getByRole('heading', { name: 'Bowling' }).waitFor()
    await context.setOffline(false)
    await page.locator('main').getByText('● LIVE').waitFor()
    console.log('Offline reopen and recovery passed')
  }
} finally {
  await browser.close()
}
