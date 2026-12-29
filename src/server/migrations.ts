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
  if (last?.version === 5) return
  if (last?.version === 4) return addClassNotices(q)
  if (last?.version === 3) return addNotices(q)
  if (last?.version === 2) return addProblemClasses(q, false)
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
    if (owners.length !== 1 || !['teacher@demo.vn', 'anhnm@email.com'].includes(owners[0].email.trim().toLowerCase()))
      throw new Error('Cần đối chiếu chủ lớp cũ trước khi nâng cấp')
  }
  if (!fresh || process.env.SEED_DEMO !== 'false') await seed(q)
  if (!last) await q(sql`insert into schema_migrations(version) values(1)`)
  const script = readFileSync('drizzle/0002_classes.sql', 'utf8')
  for (const statement of script.split(/^-- statement\s*$/m)) await q(sql.raw(statement))
  await q(sql`insert into schema_migrations(version) values(2)`)
  await addProblemClasses(q, fresh)
}

async function addNotices(q: Query) {
  await q(sql`create table notifications (
    id serial primary key, uid int not null references users on delete cascade,
    category text not null, title text not null, body text not null,
    visible_at bigint not null, seen boolean not null default false,
    publication int references assignments on delete cascade, unique(uid,publication))`)
  await q(sql`create index notification_inbox on notifications(uid,visible_at desc,id desc)`)
  await q(sql`insert into schema_migrations(version) values(4)`)
  await addClassNotices(q)
}

async function addProblemClasses(q: Query, fresh: boolean) {
  await q(sql`create table problem_classes (
    problem_id int references problems on delete cascade,
    class_id int references classes,
    primary key(problem_id,class_id))`)
  await q(sql`create index class_problems on problem_classes(class_id,problem_id)`)
  if (fresh) {
    await q(sql`insert into problem_classes(problem_id,class_id)
      select p.id,c.id from problems p join classes c on c.owner_id=p.owner_id
      where c.code='NMLT01' and p.data->>'status'='PUBLIC'`)
  } else {
    await q(sql`update problems set data=jsonb_set(data,'{status}','"PRIVATE"'::jsonb)
      where data->>'status'='PUBLIC'`)
  }
  await q(sql`insert into schema_migrations(version) values(3)`)
  await addNotices(q)
}

async function addClassNotices(q: Query) {
  await q(sql`alter table notifications add column class_id int references classes on delete set null,
    add column announcement boolean not null default false`)
  await q(sql`update notifications n set class_id=a.class_id from assignments a where n.publication=a.id`)
  await q(sql`create index class_notices on notifications(uid,class_id,visible_at desc,id desc)`)
  await q(sql`insert into schema_migrations(version) values(5)`)
}
