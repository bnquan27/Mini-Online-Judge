import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { api } from '../src/server/api'
import { connect } from '../src/server/db'
import { initialAssignment, initialProblem } from '../src/shared/model'

const origin = 'http://localhost:5173'
const db = await connect(':memory:')
const app = await api(db, origin)
async function login(email: string) {
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { origin },
    payload: { email, password: 'MiniJudge@123' },
  })
  expect(r.statusCode, r.body).toBe(200)
  return 'sid=' + r.cookies[0].value
}
let teacher: string, student: string
beforeAll(async () => {
  await db.init()
  teacher = await login('teacher@demo.vn')
  student = await login('student@demo.vn')
}, 30000)
afterAll(async () => {
  await app.close()
  await db.close()
})
function save(resource: string, payload: object) {
  return app.inject({
    method: 'POST',
    url: '/api/' + resource,
    headers: { origin, cookie: teacher },
    payload,
  })
}
function remove(path: string, cookie = teacher, source = origin) {
  return app.inject({ method: 'DELETE', url: '/api/' + path, headers: { origin: source, cookie } })
}
const draft = { ...initialAssignment, classId: 1, title: 'Bài nháp', items: [{ pid: 1, max: 10 }] }
test.each(['DRAFT', 'ASSIGNED'])('F32 rejects a past start for %s', async (status) => {
  const now = Date.now()
  const r = await save('assignments', { ...draft, status, open: now - 1, due: now + 60000 })
  expect(r.statusCode, r.body).toBe(400)
  expect(r.json().message).toContain('Giờ mở')
})

test('F33 rejects expired extensions but preserves historical start and due when extending late window', async () => {
  const now = Date.now()
  const task = { ...draft, status: 'ASSIGNED', open: now + 10000, due: now + 20000, end: now + 30000 }
  const { id } = (await save('assignments', task)).json()
  expect(id).toBeGreaterThan(0)
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 50000)
  try {
    expect((await save('assignments', { ...task, id, end: now + 40000 })).statusCode).toBe(400)
    expect((await save('assignments', { ...task, id, end: now + 60000 })).statusCode).toBe(200)
  } finally {
    clock.mockRestore()
  }
})

test.each([true, false])(
  'F41–44 close, delayed publication and reopen: publishNow=%s',
  async (publishNow) => {
    const now = Date.now()
    const task = {
      ...draft,
      title: 'Đóng ' + now,
      status: 'ASSIGNED',
      open: now + 10000,
      due: now + 90000,
      delay: true,
    }
    const { id } = (await save('assignments', task)).json()
    const path = `assignments/${id}`
    const notices = async () =>
      (await app.inject({ url: '/api/notifications?filter=grade', headers: { cookie: student } })).json()
    expect((await save(path + '/close', { publishNow })).statusCode).toBe(400)
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 20000)
    try {
      const forbidden = await app.inject({
        method: 'POST',
        url: '/api/' + path + '/close',
        headers: { origin, cookie: student },
        payload: { publishNow },
      })
      expect(forbidden.statusCode).toBe(403)
      expect((await save(path + '/close', { publishNow, reason: 'Hết tiết' })).statusCode).toBe(200)
      expect((await save(path + '/close', { publishNow })).statusCode).toBe(409)
      const grades = await notices()
      expect(grades.items.some((n: { body: string }) => n.body.includes(task.title))).toBe(publishNow)
      const reopen = { due: now + 120000, end: 0 }
      expect((await save(path + '/reopen', reopen)).statusCode).toBe(publishNow ? 409 : 200)
      if (!publishNow) {
        clock.mockReturnValue(now + 95000)
        expect(JSON.stringify(await notices())).not.toContain(task.title)
        clock.mockReturnValue(now + 121000)
        expect(JSON.stringify(await notices())).toContain(task.title)
      }
    } finally {
      clock.mockRestore()
    }
  },
)
test.each(['DRAFT', 'ASSIGNED'])('reject expired %s even with a future late window', async (status) => {
  const now = Date.now()
  const r = await save('assignments', {
    ...draft,
    status,
    open: now - 60000,
    due: now - 1000,
    end: now + 60000,
  })
  expect(r.statusCode, r.body).toBe(400)
  expect(r.json().message).toContain('Hạn nộp')
})
test.each([
  ['problems', { ...initialProblem, title: 'Đề nháp', slug: 'draft-delete' }],
  ['assignments', draft],
] as const)('delete only authorized %s drafts', async (resource, payload) => {
  const r = await save(resource, payload)
  expect(r.statusCode, r.body).toBe(200)
  const path = resource + '/' + r.json().id
  expect((await remove(path, student)).statusCode).toBe(403)
  expect((await remove(path, teacher, 'http://localhost:4321')).statusCode).toBe(403)
  expect((await remove(path)).json()).toEqual({ ok: true })
  expect((await remove(path)).statusCode).toBe(404)
})
test('draft publication intent survives reopening without granting student access', async () => {
  const p = {
    ...initialProblem,
    title: 'Dự kiến công khai',
    slug: 'draft-public-intent',
    publishPublic: true,
  }
  const saved = await save('problems', p)
  expect(saved.statusCode, saved.body).toBe(200)
  const { id } = saved.json()
  async function reopen(cookie: string) {
    const result = await app.inject({ method: 'GET', url: '/api/data', headers: { cookie } })
    expect(result.statusCode).toBe(200)
    return result.json<{ problems: { id: number }[] }>().problems.find((item) => item.id === id)
  }
  expect(await reopen(student)).toBeUndefined()
  expect(await reopen(teacher)).toMatchObject({ status: 'DRAFT', publishPublic: true })
  expect((await save('problems', { ...p, id, publishPublic: false })).statusCode).toBe(200)
  expect(await reopen(teacher)).not.toHaveProperty('publishPublic', true)
  expect(await reopen(student)).toBeUndefined()
})
test('published resources cannot be deleted as drafts', async () => {
  const now = Date.now()
  const r = await save('assignments', { ...draft, status: 'ASSIGNED', open: now + 10000, due: now + 60000 })
  expect(r.statusCode, r.body).toBe(200)
  expect((await remove('assignments/' + r.json().id)).statusCode).toBe(409)
  expect((await remove('problems/1')).statusCode).toBe(409)
})

test('F45–52 invitation removal reason is private, survives reinvitation and can be marked read', async () => {
  const get = (path: string) => app.inject({ url: '/api/' + path, headers: { cookie: student } })
  const act = (path: string) =>
    app.inject({ method: 'POST', url: '/api/' + path, headers: { origin, cookie: student }, payload: {} })
  const { id: uid, email } = (await get('me')).json()
  const { id } = (await save('classes', { name: 'Thông báo riêng', visibility: 'DISCOVERABLE' })).json()
  const invite = `classes/${id}/invite`,
    kick = `classes/${id}/members/${uid}/remove`
  expect((await save(invite, { email })).statusCode).toBe(200)
  expect((await act(`invitations/${id}/accept`)).statusCode).toBe(200)
  expect((await save(kick, { reason: 'Nhầm nhóm 42' })).statusCode).toBe(200)
  expect((await save(kick, { reason: 'Nhầm nhóm 42' })).statusCode).toBe(409)
  expect((await get(`classes/${id}`)).statusCode).toBe(403)
  expect((await save(invite, { email })).statusCode).toBe(200)
  const list = (await get('notifications?filter=class')).json()
  const matches = list.items.filter((n: { body: string }) => n.body.includes('Nhầm nhóm 42'))
  expect(matches).toHaveLength(1)
  const mark = `notifications/${matches[0].id}/read`
  expect((await save(mark, {})).statusCode).toBe(404)
  expect((await act(mark)).statusCode).toBe(200)
  expect((await get('notifications?filter=unread')).body).not.toContain('Nhầm nhóm 42')
  expect((await act('notifications/read-all')).statusCode).toBe(200)
  expect((await get('notifications')).json().unread).toBe(0)
})

test('Thông báo chỉ gửi trong lớp đang mở của đúng giảng viên', async () => {
  const post = (cookie: string, url: string, payload: object = {}) =>
    app.inject({ method: 'POST', url: '/api/' + url, headers: { origin, cookie }, payload })
  const list = async (cookie: string, suffix = '') =>
    (await app.inject({ url: '/api/notifications' + suffix, headers: { cookie } })).json()
  const route = 'classes/1/notifications'
  const message = { title: 'Lịch ôn tập', body: 'Phòng số 7' }
  expect((await post(student, route, message)).statusCode).toBe(403)
  expect((await post(teacher, route, { ...message, title: '   ' })).statusCode).toBe(400)
  const other = await app.inject({
    method: 'POST', url: '/api/auth/register', headers: { origin },
    payload: { email: 'other-gv@example.invalid', password: 'Teacher123!', name: 'GV khác', role: 'instructor' },
  })
  const outsider = 'sid=' + other.cookies[0].value
  expect((await post(outsider, route, message)).statusCode).toBe(403)
  const result = await post(teacher, route, message)
  expect(result.statusCode, result.body).toBe(200)
  expect(result.json().sent).toBe(1)
  const entry = (await list(student)).items.find((n: { title: string }) => n.title === message.title)
  expect(entry).toMatchObject({ read: false, classId: 1, announcement: true })
  expect((await list(teacher, '?classId=1')).items[0]).toMatchObject({ read: true, title: message.title })
  expect((await list(outsider)).items).toHaveLength(0)
  expect((await post(teacher, 'notifications/' + entry.id + '/read')).statusCode).toBe(404)
  await post(student, 'notifications/' + entry.id + '/read')
  expect((await list(student)).items[0].read).toBe(true)
  const room = (await save('classes', { name: 'Lớp riêng', visibility: 'DISCOVERABLE' })).json()
  expect((await post(teacher, 'classes/' + room.id + '/notifications', message)).json().sent).toBe(0)
  expect((await list(student)).items.filter((n: { title: string }) => n.title === message.title)).toHaveLength(1)
  expect((await post(student, 'classes/' + room.id + '/join')).statusCode).toBe(200)
  expect((await post(teacher, 'classes/' + room.id + '/notifications', message)).json().sent).toBe(0)
  expect((await list(student, '?classId=' + room.id)).total).toBe(0)
  const unread = (await list(teacher, '?classId=' + room.id)).unread
  expect(unread).toBeGreaterThan(0)
  await post(teacher, 'notifications/read-all?classId=1')
  expect((await list(teacher, '?classId=' + room.id)).unread).toBe(unread)
  expect((await post(teacher, 'classes/' + room.id + '/archive')).statusCode).toBe(200)
  expect((await post(teacher, 'classes/' + room.id + '/notifications', message)).statusCode).toBe(403)
})
