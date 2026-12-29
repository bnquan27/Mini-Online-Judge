import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { closesAt, published, type Assignment, type User } from '../shared/model'
import { check, requireInstructor, requireOpenClass } from './access'
import type { Query } from './db'
import { assignmentNotice } from './notices'

const timestamp = z.int().min(0).max(8640000000000000)
export const windowAction = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('close'),
    payload: z.strictObject({
      publishNow: z.boolean().default(false),
      reason: z.string().trim().max(500).optional(),
    }),
  }),
  z.object({ action: z.literal('reopen'), payload: z.strictObject({ due: timestamp, end: timestamp }) }),
])

export async function changeWindow(q: Query, user: User, id: number, change: z.infer<typeof windowAction>) {
  requireInstructor(user)
  const [row] = await q<{ data: Assignment; class_id: number }>(
    sql`select data,class_id from assignments where id=${id} for update`,
  )
  check(row, 'Không tìm thấy bài thực hành.', 404)
  await requireOpenClass(q, user, row.class_id)
  const task = { ...row.data, classId: row.class_id, id }
  check(task.status === 'ASSIGNED', 'Chỉ áp dụng cho bài đã giao.', 409)
  const now = Date.now()
  if (change.action === 'close') {
    check(now >= task.open, 'Bài chưa mở.', 400)
    check(now < closesAt(task), 'Bài đã đóng.', 409)
    task.publishAt = task.delay && !change.payload.publishNow ? closesAt(task) : now
    task.closedAt = now
    task.closeReason = change.payload.reason || undefined
  } else {
    check(now >= closesAt(task), 'Bài chưa đóng.', 409)
    check(!task.delay || !published(task, now), 'Điểm trì hoãn đã công bố.', 409)
    const { due, end } = change.payload
    check(due > now && !!end === !!task.end && (!end || end > due), 'Kiểm tra hạn nộp và hạn muộn mới.', 400)
    task.due = due
    task.end = end
    delete task.closedAt
    delete task.publishAt
    delete task.closeReason
  }
  await q(sql`update assignments set data=${JSON.stringify(task)} where id=${id}`)
  await assignmentNotice(q, task, change.action)
  return { id }
}
