import { connect } from './db'
import { sql } from 'drizzle-orm'
import { api } from './api'
const db = await connect()
await db.init()
if (!process.env.DATABASE_URL) {
  const expire = async () => {
    await db.q(
      sql`update submissions set status='DONE',finished=now(),verdict='SYSTEM_ERROR' where status='PENDING' and created<${Date.now() - 20000}`,
    )
  }
  await expire()
  setInterval(() => void expire().catch(console.error), 2000).unref()
}
const app = await api(db)
console.log(
  await app.listen({ port: Number(process.env.PORT || 3000), host: process.env.HOST || '127.0.0.1' }),
)
