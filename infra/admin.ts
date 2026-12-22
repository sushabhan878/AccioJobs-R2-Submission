import { db } from '../packages/db/index.ts'
const email = process.argv[2]?.trim().toLowerCase()
if (!email) throw Error('Supply account email')
const r = await db.query("update users set role='admin' where email=$1", [email])
await db.end()
if (!r.rowCount) throw Error('Unknown account')
