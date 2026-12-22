import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { Query } from './db'
import type { User } from '../shared/model'
import type { ClassInput, ClassSummary, Classroom, ClassFilters } from '../shared/classes'
import { check, requireClassOwner, requireInstructor, requireStudent } from './access'

const fields = sql`id, name, code, description, semester, visibility, status, owner_id as "ownerId",
 (extract(epoch from created_at)*1000)::bigint::float8 as "createdAt",
 (extract(epoch from updated_at)*1000)::bigint::float8 as "updatedAt"`

export async function activeClass(q: Query, id: number) {
  const [row] = await q<{ status: string; visibility: string }>(
    sql`select status,visibility from classes where id=${id} for update`,
  )
  check(row, 'Không tìm thấy lớp.', 404)
  check(row.status === 'ACTIVE', 'Lớp đã lưu trữ.', 409)
  return row
}

export function generateClassCode() {
  return randomBytes(5).toString('hex').toUpperCase()
}
export async function createClass(q: Query, user: User, input: ClassInput) {
  const owner = requireInstructor(user)
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = input.code?.trim().toUpperCase() || generateClassCode()
    const [row] =
      await q<Classroom>(sql`insert into classes(name,code,description,semester,visibility,owner_id)
 values(${input.name},${code},${input.description},${input.semester},${input.visibility},${owner.id})
 on conflict do nothing returning ${fields}`)
    if (row) return row
    if (input.code) break
  }
  throw Object.assign(Error('Mã lớp đã tồn tại. Hãy thử mã khác.'), {
    statusCode: 409,
    field: 'code',
  })
}
export async function updateClass(q: Query, user: User, id: number, input: ClassInput) {
  const current = await requireClassOwner(q, user, id)
  await activeClass(q, id)
  const [row] =
    await q<Classroom>(sql`update classes set name=${input.name},code=${input.code?.trim().toUpperCase() || current.code},
 description=${input.description},semester=${input.semester},visibility=${input.visibility},updated_at=now()
 where id=${id} and owner_id=${user.id} returning ${fields}`)
  return row
}
export async function archiveClass(q: Query, user: User, id: number) {
  await requireClassOwner(q, user, id)
  await activeClass(q, id)
  const [row] = await q<Classroom>(
    sql`update classes set status='ARCHIVED',updated_at=now() where id=${id} and owner_id=${user.id} returning ${fields}`,
  )
  return row
}
export const summary = sql`c.id,c.code,c.name,c.description,c.semester,c.visibility,c.status,u.name as "instructorName",
 (select count(*)::int from class_members cm join users s on s.id=cm.student_id
  where cm.class_id=c.id and cm.status='ACTIVE' and s.status='ACTIVE') as "memberCount",
 m.status as "membershipStatus"`

export function pendingCounts(user: User) {
  return user.role === 'instructor'
    ? sql`,
    (select count(*)::int from class_members where class_id=c.id and status='REQUESTED') as "requestedCount",
    (select count(*)::int from class_members where class_id=c.id and status='INVITED') as "invitedCount"`
    : sql``
}

export async function listClasses(q: Query, user: User) {
  return q<ClassSummary>(sql`select ${summary}${pendingCounts(user)} from classes c join users u on c.owner_id=u.id
 left join class_members m on m.class_id=c.id and m.student_id=${user.id}
 where ${user.role === 'instructor' ? sql`c.owner_id=${user.id}` : sql`m.status='ACTIVE'`} order by c.updated_at desc,c.id desc`)
}

export async function searchClasses(q: Query, user: User, { query, page, pageSize }: ClassFilters) {
  requireStudent(user)
  const from = sql`from classes c join users u on c.owner_id=u.id
 left join class_members m on m.class_id=c.id and m.student_id=${user.id}
 where c.status='ACTIVE' and c.visibility='DISCOVERABLE' and u.status='ACTIVE'
 and strpos(lower(concat_ws(' ',c.code,c.name,u.name)),lower(${query || ''}))>0`
  const [{ total }] = await q<{ total: number }>(sql`select count(*)::int as total ${from}`)
  const items = await q<ClassSummary>(
    sql`select ${summary} ${from} order by c.name,c.id limit ${pageSize} offset ${(page - 1) * pageSize}`,
  )
  return { items, total, page, pageSize }
}
