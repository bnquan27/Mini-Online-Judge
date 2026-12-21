import { readFileSync } from 'node:fs'
import { sql } from 'drizzle-orm'
import type { Query } from './db'

export async function migrate(q: Query, seed: (q: Query) => Promise<void>) {
  await q(sql`select pg_advisory_xact_lock(67286413)`)
  await q(
    sql`create table if not exists schema_migrations(version int primary key, applied_at timestamptz not null default now())`,
  )
  const [last] = await q<{ version: number }>(
    sql`select version from schema_migrations order by version desc limit 1`,
  )
  if (last?.version === 2) return
  if (last && last.version !== 1) throw new Error('Phiên bản dữ liệu không tương thích')
  const [existing] = await q<{ count: number }>(
    sql`select count(*)::int from information_schema.tables where table_schema=current_schema() and table_name in ('users','sessions','problems','assignments','submissions')`,
  )
  if (existing.count !== 0 && existing.count !== 5) throw new Error('Schema cũ không đầy đủ')
  if (!existing.count) {
    for (const statement of readFileSync('drizzle/0001.sql', 'utf8').split(';'))
      if (statement.trim()) await q(sql.raw(statement))
  }
  await q(sql`lock table users, assignments, problems, submissions in access exclusive mode`)
  const fresh = !existing.count
  if (!fresh) {
    const owners = await q<{ email: string }>(sql`select email from users where role='instructor'`)
    if (owners.length !== 1 || owners[0].email.trim().toLowerCase() !== 'teacher@demo.vn')
      throw new Error('Cần đối chiếu chủ lớp cũ trước khi nâng cấp')
  }
  if (!fresh || process.env.SEED_DEMO !== 'false') await seed(q)
  if (!last) await q(sql`insert into schema_migrations(version) values(1)`)
  const script = readFileSync('drizzle/0002_classes.sql', 'utf8')
  for (const statement of script.split(/^-- statement\s*$/m)) await q(sql.raw(statement))
  await q(sql`insert into schema_migrations(version) values(2)`)
}
