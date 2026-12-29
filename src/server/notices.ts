import { sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  closesAt,
  invitationTitle,
  noticeCategory,
  type Assignment,
  type Notice,
  type User,
} from '../shared/model'
import type { MembershipAction } from '../shared/classes'
import type { Query } from './db'
import { check, requireInstructor, requireOpenClass } from './access'

const titles: Record<MembershipAction, string> = {
  INVITE: invitationTitle,
  REQUEST: 'Có yêu cầu tham gia lớp',
  APPROVE: 'Bạn đã được duyệt vào lớp',
  REJECT: 'Yêu cầu tham gia bị từ chối',
  ACCEPT: 'Sinh viên đã nhận lời mời',
  DECLINE: 'Sinh viên đã từ chối lời mời',
  REMOVE: 'Bạn đã bị loại khỏi lớp',
  LEAVE: 'Sinh viên đã rời lớp',
  CANCEL_REQUEST: 'Sinh viên đã hủy yêu cầu',
  REVOKE_INVITATION: 'Lời mời đã được thu hồi',
}

export async function membershipNotice(
  q: Query,
  id: number,
  uid: number,
  action: MembershipAction,
  fromTeacher: boolean,
  reason: string | null,
) {
  const detail = reason
    ? ` · Lý do: ${reason}`
    : action === 'REMOVE'
      ? ' · Giảng viên không cung cấp lý do.'
      : ''
  await q(sql`insert into notifications(class_id,uid,category,title,body,visible_at)
    select c.id,case when ${fromTeacher} then u.id else c.owner_id end, 'class', ${titles[action]},
      c.code || ' · ' || c.name || case when ${fromTeacher} then '' else ' · ' || u.name end || ${detail}, ${Date.now()}
    from classes c join users u on u.id=${uid} where c.id=${id}`)
}

export async function assignmentNotice(
  q: Query,
  task: Assignment,
  event: 'assign' | 'extend' | 'close' | 'reopen',
) {
  const title = {
    assign: 'Bài thực hành mới',
    extend: 'Bài thực hành được gia hạn',
    close: 'Bài thực hành đã đóng sớm',
    reopen: 'Bài thực hành đã mở lại',
  }[event]
  const now = Date.now()
  const format = (t: number) =>
    new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
  const detail =
    event === 'close'
      ? task.closeReason
        ? ` · Lý do: ${task.closeReason}`
        : ''
      : ` · Hạn nộp: ${format(task.due)}${task.end ? ` · Hạn muộn: ${format(task.end)}` : ''} (UTC+7)`
  const body = sql`c.code || ' · ' || c.name || ' · ' || ${task.title}`
  const recipients = sql`from class_members m join classes c on c.id=m.class_id where c.id=${task.classId} and m.status='ACTIVE'`
  await q(sql`insert into notifications(class_id,uid,category,title,body,visible_at)
    select c.id,m.student_id,'assignment',${title},${body} || ${detail},${now} ${recipients}`)
  if (!task.delay) return
  const at = task.publishAt ?? closesAt(task)
  await q(sql`insert into notifications(class_id,uid,category,title,body,visible_at,publication)
    select c.id,m.student_id,'grade','Đã đến thời điểm công bố điểm',${body},${at},${task.id} ${recipients}
    on conflict(uid,publication) do update set visible_at=excluded.visible_at`)
}

export const announcement = z.object({
  title: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(4000),
})

export async function announce(
  q: Query,
  user: User,
  id: number,
  message: z.infer<typeof announcement>,
) {
  const room = await requireOpenClass(q, requireInstructor(user), id)
  const body = room.code + ' · ' + room.name + '\n' + message.body
  const recipients =
    await q(sql`insert into notifications(uid,class_id,category,title,body,visible_at,announcement,seen)
    select recipient, ${id}, 'class', ${message.title}, ${body}, ${Date.now()}, true, recipient=${user.id}
    from (select ${user.id}::int as recipient union all
      select m.student_id from class_members m join users u on u.id=m.student_id
      where m.class_id=${id} and m.status='ACTIVE' and u.status='ACTIVE') audience returning id`)
  return { sent: recipients.length - 1 }
}

export const inboxQuery = z.object({
  classId: z.coerce.number().int().positive().max(2147483647).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  filter: z.union([noticeCategory, z.enum(['all', 'unread'])]).default('all'),
})
function visibleTo(uid: number, classId?: number) {
  return sql`uid=${uid} and ${classId ? sql`class_id=${classId}` : sql`true`} and visible_at<=${Date.now()}`
}
export async function inbox(
  q: Query,
  uid: number,
  { page, filter, classId }: z.infer<typeof inboxQuery>,
) {
  const visible = visibleTo(uid, classId)
  const match =
    filter === 'all' ? sql`true` : filter === 'unread' ? sql`not seen` : sql`category=${filter}`
  const [counts] = await q<{
    total: number
    unread: number
  }>(sql`select count(*) filter(where ${match})::int total,
    count(*) filter(where not seen)::int unread from notifications where ${visible}`)
  const items =
    await q<Notice>(sql`select id,class_id as "classId",announcement,category,title,body,visible_at::float8 as created,seen as "read"
    from notifications where ${visible} and ${match} order by visible_at desc,id desc limit 20 offset ${(page - 1) * 20}`)
  return { ...counts, items }
}
export async function markRead(q: Query, uid: number, id?: number, classId?: number) {
  const rows = await q(
    sql`update notifications set seen=true where ${visibleTo(uid, classId)} and ${id ? sql`id=${id}` : sql`not seen`} returning id`,
  )
  check(!id || rows.length, 'Không tìm thấy thông báo.', 404)
  return { ok: true }
}
