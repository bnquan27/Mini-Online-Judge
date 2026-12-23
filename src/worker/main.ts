import { connect } from '../server/db'
import { setTimeout as sleep } from 'node:timers/promises'
import { claim, finish, reap } from './queue'
import { grade, cleanup, workerScope } from './runner'
workerScope()
if (!process.env.DATABASE_URL) throw Error('Worker requires DATABASE_URL')
const { q } = await connect()
async function sweep() {
  for (const row of await reap(q)) await cleanup(row.id)
}
await sweep()
setInterval(() => void sweep().catch(console.error), 10000)
while (true) {
  try {
    const j = await claim(q)
    if (!j) {
      await sleep(400)
      continue
    }
    try {
      await grade(q, j)
    } catch (err) {
      console.error(err)
      await finish(q, j, [], 'SYSTEM_ERROR')
    }
  } catch (err) {
    console.error(err)
    await sleep(2000)
  }
}
