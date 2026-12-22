import { afterAll, beforeAll, expect, test } from 'vitest'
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
  const p = { ...initialProblem, title: 'Dự kiến công khai', slug: 'draft-public-intent', publishPublic: true }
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
  const r = await save('assignments', { ...draft, status: 'ASSIGNED', open: now - 1000, due: now + 60000 })
  expect(r.statusCode, r.body).toBe(200)
  expect((await remove('assignments/' + r.json().id)).statusCode).toBe(409)
  expect((await remove('problems/1')).statusCode).toBe(409)
})
