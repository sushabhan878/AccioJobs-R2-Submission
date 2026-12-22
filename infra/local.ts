import Embedded from 'embedded-postgres'
import { existsSync } from 'node:fs'
const pg = new Embedded({
  databaseDir: '.pgdata',
  user: 'postgres',
  password: 'kriklocal',
  port: 55432,
  persistent: true,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1'],
})
if (!existsSync('.pgdata/PG_VERSION')) await pg.initialise()
await pg.start()
for (const event of ['SIGINT', 'SIGTERM'])
  process.once(event, async () => {
    await pg.stop()
    process.exit()
  })
