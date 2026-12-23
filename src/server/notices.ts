import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { closesAt, invitationTitle, noticeCategory, type Assignment, type Notice } from '../shared/model'
import type { MembershipAction } from '../shared/classes'
import type { Query } from './db'
import { check } from './access'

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
  await q(sql`insert into notifications(uid,category,title,body,visible_at)
    select case when ${fromTeacher} then u.id else c.owner_id end, 'class', ${titles[action]},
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
  const format = (t: number) => new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
  const detail =
    event === 'close'
      ? task.closeReason
        ? ` · Lý do: ${task.closeReason}`
        : ''
      : ` · Hạn nộp: ${format(task.due)}${task.end ? ` · Hạn muộn: ${format(task.end)}` : ''} (UTC+7)`
  const body = sql`c.code || ' · ' || c.name || ' · ' || ${task.title}`
  const recipients = sql`from class_members m join classes c on c.id=m.class_id where c.id=${task.classId} and m.status='ACTIVE'`
  await q(sql`insert into notifications(uid,category,title,body,visible_at)
    select m.student_id,'assignment',${title},${body} || ${detail},${now} ${recipients}`)
  if (!task.delay) return
  const at = task.publishAt ?? closesAt(task)
  await q(sql`insert into notifications(uid,category,title,body,visible_at,publication)
    select m.student_id,'grade','Đã đến thời điểm công bố điểm',${body},${at},${task.id} ${recipients}
    on conflict(uid,publication) do update set visible_at=excluded.visible_at`)
}

export const inboxQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  filter: z.union([noticeCategory, z.enum(['all', 'unread'])]).default('all'),
})
function visibleTo(uid: number) {
  return sql`uid=${uid} and visible_at<=${Date.now()}`
}
export async function inbox(q: Query, uid: number, { page, filter }: z.infer<typeof inboxQuery>) {
  const visible = visibleTo(uid)
  const match = filter === 'all' ? sql`true` : filter === 'unread' ? sql`not seen` : sql`category=${filter}`
  const [counts] = await q<{
    total: number
    unread: number
  }>(sql`select count(*) filter(where ${match})::int total,
    count(*) filter(where not seen)::int unread from notifications where ${visible}`)
  const items = await q<Notice>(sql`select id,category,title,body,visible_at::float8 as created,seen as "read"
    from notifications where ${visible} and ${match} order by visible_at desc,id desc limit 20 offset ${(page - 1) * 20}`)
  return { ...counts, items }
}
export async function markRead(q: Query, uid: number, id?: number) {
  const rows = await q(
    sql`update notifications set seen=true where ${visibleTo(uid)} and ${id ? sql`id=${id}` : sql`not seen`} returning id`,
  )
  check(!id || rows.length, 'Không tìm thấy thông báo.', 404)
  return { ok: true }
}
