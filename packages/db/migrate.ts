import {readFile} from 'node:fs/promises'
import {initial} from '../contracts/index.ts'
import {db,tx} from './index.ts'
await tx(async c=>{
await c.query("select pg_advisory_xact_lock(17001)")
await c.query("create table if not exists migrations(version int primary key)")
if(!(await c.query('select 1 from migrations where version=1')).rowCount){
await c.query(await readFile(new URL('./001.sql',import.meta.url),'utf8'))
await c.query("insert into matches(id,state) values('demo',$1)",[initial()])
await c.query("insert into innings values('demo',1,1,$1)",[initial()])
await c.query('insert into migrations values(1)')
}})
await db.end()
