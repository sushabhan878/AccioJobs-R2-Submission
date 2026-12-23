import assert from 'node:assert/strict'
import { reserve } from '../packages/ai/openrouter.ts'
import { db } from '../packages/db/index.ts'
if (!/^test_\d+$/.test((await db.query('select current_schema() s')).rows[0].s))
  throw Error('Only run inside integration test schema')
try {
  assert.equal(
    (await Promise.all(Array.from({ length: 25 }, () => reserve()))).filter(Boolean).length,
    20,
  )
  await db.query("update inference_attempts set at=now()-interval '2 minutes'")
  assert.equal(await reserve('commentary'), false)
  await db.query(
    "insert into inference_attempts(at) select now()-interval '2 hours' from generate_series(1,29)",
  )
  assert.equal(await reserve(), true)
  assert.equal(await reserve(), false)
  await db.query("update inference_attempts set at=now()-interval '25 hours'")
  assert.equal(await reserve('commentary'), true)
  assert.equal(await reserve(), true)
} finally {
  await db.end()
}
