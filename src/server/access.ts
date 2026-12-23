import { sql } from 'drizzle-orm'
import type { Query } from './db'
import type { Classroom } from '../shared/classes'
import type { User } from '../shared/model'

export function check(ok: unknown, message = 'Bạn không có quyền truy cập.', statusCode = 403): asserts ok {
  if (!ok) throw Object.assign(new Error(message), { statusCode })
}
export function requireInstructor(user: User) {
  check(user.role === 'instructor' && user.status === 'ACTIVE' && !user.temporary)
  return user
}
export function requireStudent(user: User) {
  check(user.role === 'student' && user.status === 'ACTIVE' && !user.temporary)
  return user
}
export async function requireClassAccess(q: Query, user: User, classId: number) {
  check(user.status === 'ACTIVE' && !user.temporary)
  const [room] =
    await q<Classroom>(sql`select id,code,name,description,semester,visibility,status,owner_id as "ownerId",
    (extract(epoch from created_at)*1000)::float8 as "createdAt", (extract(epoch from updated_at)*1000)::float8 as "updatedAt"
    from classes where id=${classId} and (owner_id=${user.id} or exists
      (select 1 from class_members where class_id=classes.id and student_id=${user.id} and status='ACTIVE'))`)
  check(room)
  return room
}
export function requireClassOwner(q: Query, user: User, classId: number) {
  return requireClassAccess(q, requireInstructor(user), classId)
}
export function requireActiveMember(q: Query, user: User, classId: number) {
  return requireClassAccess(q, requireStudent(user), classId)
}
export async function requireOpenClass(q: Query, user: User, classId: number) {
  const room = await requireClassAccess(q, user, classId)
  check((await q(sql`select id from classes where id=${classId} and status='ACTIVE' for share`)).length)
  if (user.role === 'student')
    check(
      (
        await q(
          sql`select student_id from class_members where class_id=${classId} and student_id=${user.id} and status='ACTIVE' for share`,
        )
      ).length,
    )
  return room
}
