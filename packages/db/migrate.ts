import { readFile, readdir } from 'node:fs/promises'
import { initial } from '../contracts/index.ts'
import { db, tx } from './index.ts'
const dir = new URL('./', import.meta.url)
try {
  await tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(17001)')
    await c.query('create table if not exists migrations(version int primary key)')
    for (const file of (await readdir(dir)).filter((f) => /^\d{3}\.sql$/.test(f)).sort()) {
      const version = Number(file.slice(0, 3))
      if ((await c.query('select 1 from migrations where version=$1', [version])).rowCount) continue
      await c.query(await readFile(new URL(file, dir), 'utf8'))
      if (version === 1) {
        await c.query("insert into matches(id,state) values('demo',$1)", [initial()])
        await c.query("insert into innings values('demo',1,1,$1)", [initial()])
      }
      await c.query('insert into migrations values($1)', [version])
    }
  })
} finally {
  await db.end()
}
