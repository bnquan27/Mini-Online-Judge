import { sql } from 'drizzle-orm'
import type { Query } from './db'
import type { User } from '../shared/model'
import type {
  ClassMembership,
  MembershipAction,
  MembershipStatus,
  MemberFilters,
  ClassMemberView,
  StudentIdentifier,
} from '../shared/classes'
import { check, requireClassOwner, requireStudent } from './access'
import { activeClass, summary } from './classes'
import { membershipNotice } from './notices'

type State = MembershipStatus | null
const again: State[] = [null, 'REJECTED', 'DECLINED', 'CANCELLED', 'LEFT']
const rules: Record<MembershipAction, [string, State[], MembershipStatus]> = {
  REQUEST: ['student', again, 'REQUESTED'],
  CANCEL_REQUEST: ['student', ['REQUESTED'], 'CANCELLED'],
  APPROVE: ['instructor', ['REQUESTED'], 'ACTIVE'],
  REJECT: ['instructor', ['REQUESTED'], 'REJECTED'],
  INVITE: ['instructor', [...again, 'REMOVED'], 'INVITED'],
  REVOKE_INVITATION: ['instructor', ['INVITED'], 'CANCELLED'],
  ACCEPT: ['student', ['INVITED'], 'ACTIVE'],
  DECLINE: ['student', ['INVITED'], 'DECLINED'],
  LEAVE: ['student', ['ACTIVE'], 'LEFT'],
  REMOVE: ['instructor', ['ACTIVE'], 'REMOVED'],
}
export function transitionMembership(
  current: State,
  action: MembershipAction,
  actor: User['role'],
) {
  const [role, from, to] = rules[action]
  check(actor === role, 'Không có quyền thực hiện.', 403)
  check(from.includes(current), 'Trạng thái thành viên đã thay đổi. Vui lòng kiểm tra lại.', 409)
  return to
}
const times = sql`(extract(epoch from requested_at)*1000)::bigint::float8 as "requestedAt",
 (extract(epoch from invited_at)*1000)::bigint::float8 as "invitedAt",
 (extract(epoch from joined_at)*1000)::bigint::float8 as "joinedAt",
 (extract(epoch from updated_at)*1000)::bigint::float8 as "updatedAt"`

export async function changeMembership(
  q: Query,
  user: User,
  id: number,
  action: MembershipAction,
  studentId = user.id,
  reason: string | null = null,
) {
  if (rules[action][0] === 'instructor') await requireClassOwner(q, user, id)
  else {
    requireStudent(user)
    check(studentId === user.id, 'Không có quyền thực hiện.', 403)
  }
  const c = await activeClass(q, id)
  if (action === 'REQUEST') check(c.visibility === 'DISCOVERABLE', 'Lớp chỉ nhận lời mời.', 403)
  const [student] = await q(
    sql`select id from users where id=${studentId} and role='student' and status='ACTIVE' for share`,
  )
  check(student, 'Không tìm thấy sinh viên đang hoạt động.', 404)
  const [old] = await q<ClassMembership>(
    sql`select status from class_members where class_id=${id} and student_id=${studentId} for update`,
  )
  const status = transitionMembership(old?.status ?? null, action, user.role)
  const [row] =
    await q<ClassMembership>(sql`insert into class_members as cm(class_id,student_id,status,reason,requested_at,invited_at,joined_at,updated_at)
 values(${id},${studentId},${status},${reason},${status === 'REQUESTED' ? sql`now()` : null},${status === 'INVITED' ? sql`now()` : null},${status === 'ACTIVE' ? sql`now()` : null},now())
 on conflict(class_id,student_id) do update set status=excluded.status,reason=excluded.reason,
 requested_at=case when excluded.status in ('REQUESTED','INVITED') then excluded.requested_at else cm.requested_at end,
 invited_at=case when excluded.status in ('REQUESTED','INVITED') then excluded.invited_at else cm.invited_at end,
 joined_at=case when excluded.status in ('REQUESTED','INVITED','ACTIVE') then excluded.joined_at else cm.joined_at end,
 updated_at=now() where cm.status=${old?.status ?? null}
 returning class_id as "classId",student_id as "studentId",status,reason,${times}`)
  check(row, 'Trạng thái thành viên đã thay đổi.', 409)
  await membershipNotice(q, id, studentId, action, user.role === 'instructor', reason)
  if (status === 'ACTIVE') {
    await q(sql`insert into notifications(uid,category,title,body,visible_at,publication)
      select ${studentId},'grade','Đã đến thời điểm công bố điểm',c.code || ' · ' || c.name || ' · ' || (a.data->>'title'),
        schedule.at,a.id from assignments a join classes c on c.id=a.class_id
        cross join lateral (select coalesce((a.data->>'publishAt')::bigint,nullif((a.data->>'end')::bigint,0),(a.data->>'due')::bigint) as at) schedule
      where a.class_id=${id} and a.data->>'status'='ASSIGNED' and a.data->>'delay'='true' and schedule.at>${Date.now()}
      on conflict(uid,publication) do nothing`)
  }
  if (status === 'REMOVED' || status === 'LEFT') {
    await q(sql`delete from notifications where uid=${studentId} and visible_at > ${Date.now()}
      and publication in (select id from assignments where class_id=${id})`)
  }
  return row
}

export async function listMembers(
  q: Query,
  user: User,
  id: number,
  { query, status, page, pageSize }: MemberFilters,
) {
  await requireClassOwner(q, user, id)
  const from = sql`from class_members m join users u on u.id=m.student_id where m.class_id=${id}
 and (m.status<>'ACTIVE' or u.status='ACTIVE')
 ${status ? sql`and m.status=${status}` : sql``}
 and strpos(lower(concat_ws(' ',u.code,u.name)),lower(${query || ''}))>0`
  const [{ total }] = await q<{ total: number }>(sql`select count(*)::int as total ${from}`)
  const items =
    await q<ClassMemberView>(sql`select m.student_id as "studentId",u.code,u.name,u.email,m.status,m.reason,${times}
 ${from} order by m.updated_at desc,m.student_id limit ${pageSize} offset ${(page - 1) * pageSize}`)
  return { items, total, page, pageSize }
}

export async function myRelations(q: Query, user: User, invitations: boolean) {
  requireStudent(user)
  return q(sql`select row_to_json(info) as classroom,m.status,m.reason,
 (extract(epoch from m.requested_at)*1000)::bigint::float8 as "requestedAt",
 (extract(epoch from m.invited_at)*1000)::bigint::float8 as "invitedAt"
 from class_members m join classes c on c.id=m.class_id join users u on u.id=c.owner_id
 cross join lateral (select ${summary}) info
 where m.student_id=${user.id} and ${invitations ? sql`m.status='INVITED' and c.status='ACTIVE'` : sql`m.requested_at is not null`} order by m.updated_at desc,m.class_id`)
}

export async function invitationChecks(
  q: Query,
  user: User,
  id: number,
  rows: StudentIdentifier[],
) {
  await requireClassOwner(q, user, id)
  await activeClass(q, id)
  const codes = rows.map((r) => r.code?.trim().toUpperCase()).filter(Boolean)
  const emails = rows.map((r) => r.email?.trim().toLowerCase()).filter(Boolean)
  const found = await q<{
    id: number
    code: string
    email: string
    status: State
  }>(sql`select u.id,upper(u.code) as code,lower(u.email) as email,m.status from users u
 left join class_members m on m.class_id=${id} and m.student_id=u.id
 where u.role='student' and u.status='ACTIVE' and (upper(u.code) in (select jsonb_array_elements_text(${JSON.stringify(codes)}::jsonb)) or lower(u.email) in (select jsonb_array_elements_text(${JSON.stringify(emails)}::jsonb)))`)
  const seen = new Set<number>()
  return rows.map((r) => {
    const code = r.code?.trim().toUpperCase(),
      email = r.email?.trim().toLowerCase()
    const byCode = code ? found.find((u) => u.code === code) : undefined
    const byEmail = email ? found.find((u) => u.email === email) : undefined
    const student = byCode || byEmail
    if (!student)
      return { message: 'Không tìm thấy tài khoản sinh viên đang hoạt động.', error: 404 }
    if (code && email && byCode !== byEmail)
      return { message: 'MSSV và email không khớp.', error: 400 }
    if (seen.has(student.id)) return { message: 'Trùng sinh viên trong tệp.', error: 409 }
    seen.add(student.id)
    if (student.status === 'ACTIVE') return { message: 'Đã tham gia lớp.', error: 409 }
    if (student.status === 'INVITED') return { message: 'Đã mời.', error: 409 }
    if (student.status === 'REQUESTED') return { message: 'Đang xin vào lớp.', error: 409 }
    return { message: null, studentId: student.id }
  })
}
