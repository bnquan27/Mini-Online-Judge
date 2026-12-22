import { afterAll, beforeAll, expect, test } from 'vitest'
import { sql } from 'drizzle-orm'
import { api } from '../src/server/api'
import { connect } from '../src/server/db'
import { initialAssignment, type Problem } from '../src/shared/model'

const db = await connect(':memory:')
const origin = 'http://localhost:5173'
const app = await api(db, origin)
const call = (cookie: string, path: string, payload?: object) =>
  app.inject({ method: payload ? 'POST' : 'GET', url: '/api/' + path, headers: { cookie, origin }, payload })
async function login(email: string) {
  const r = await call('', 'auth/login', { email, password: 'MiniJudge@123' })
  expect(r.statusCode).toBe(200)
  return 'sid=' + r.cookies[0].value
}
let teacher: string, student: string, sample: Problem
beforeAll(async () => {
  await db.init()
  teacher = await login('teacher@demo.vn')
  student = await login('student@demo.vn')
  sample = (await call(teacher, 'data')).json<{ problems: Problem[] }>().problems[0]
  await db.q(sql`insert into classes(code,name,owner_id) values('ROOM2','Room 2',1),('ROOM3','Room 3',1)`)
  await db.q(
    sql`insert into users(email,name,role,status,hash) values('other@demo.vn','Other','instructor','ACTIVE','-')`,
  )
  await db.q(
    sql`insert into classes(code,name,owner_id) select 'ROOM4','Room 4',id from users where email='other@demo.vn'`,
  )
}, 30000)
afterAll(async () => {
  await app.close()
  await db.close()
})

async function find(id: number) {
  const res = await call(student, 'data')
  expect(res.statusCode).toBe(200)
  return res.json<{ problems: Problem[] }>().problems.find((p) => p.id === id)
}
async function create(slug: string, classIds: number[]) {
  const res = await call(teacher, 'problems', {
    ...sample,
    id: 0,
    slug,
    classIds,
    authorName: 'Fake',
    ownerId: 99,
  })
  expect(res.statusCode, res.body).toBe(200)
  return res.json<{ id: number }>().id
}
const request = () => ({ language: 'py', source: 'print(1)', request: crypto.randomUUID() })
test('publication requires distinct owned active classes', async () => {
  for (const ids of [[], [1, 1], [1, 4], [999]]) {
    const res = await call(teacher, 'problems', { ...sample, classIds: ids })
    expect(res.statusCode).toBe(ids.length === 0 || ids[0] === ids[1] ? 400 : 403)
  }
  expect((await find(sample.id))?.classIds).toEqual([1])
})
test('only shared memberships are visible and losing the last one revokes practice and receipts', async () => {
  const id = await create('f21-shared', [2, 3])
  await db.q(
    sql`insert into class_members(class_id,student_id,status) values(2,2,'REQUESTED'),(3,2,'INVITED')`,
  )
  expect(await find(id)).toBeUndefined()
  const rooms = (await call(teacher, 'classes')).json()
  expect(rooms).toContainEqual(expect.objectContaining({ id: 2, requestedCount: 1, invitedCount: 0 }))
  expect(rooms).toContainEqual(expect.objectContaining({ id: 3, requestedCount: 0, invitedCount: 1 }))
  expect((await call(student, 'classes')).body).not.toContain('requestedCount')
  expect((await call(student, `problems/${id}/run`, request())).statusCode).toBe(403)
  await db.q(sql`update class_members set status='ACTIVE' where class_id=2`)
  const p = await find(id)
  expect(p).toMatchObject({ authorName: 'Nguyễn Minh Anh', classIds: [2], practiceAllowed: true })
  expect(p?.tests.every((t) => t.sample)).toBe(true)
  const submitted = await call(student, `problems/${id}/submissions`, request())
  expect(submitted.statusCode).toBe(202)
  const sid = submitted.json().id
  await db.q(sql`update submissions set status='DONE',verdict='AC',score=100 where id=${sid}`)
  await db.q(sql`update class_members set status='ACTIVE' where class_id=3`)
  expect((await find(id))?.classIds).toEqual([2, 3])
  await db.q(sql`update class_members set status='LEFT' where class_id=2`)
  expect((await find(id))?.classIds).toEqual([3])
  await db.q(sql`update class_members set status='REMOVED' where class_id=3`)
  expect(await find(id)).toBeUndefined()
  expect((await call(student, `submissions/${sid}`)).statusCode).toBe(403)
  expect((await call(student, `problems/${id}/submissions`, request())).statusCode).toBe(403)
  expect((await call(student, 'data')).json()).toMatchObject({ jobs: [], ranks: { 0: [] } })
})
test('assignment access never opens practice and expires unless review is allowed', async () => {
  const id = await create('f21-assigned', [3])
  const now = Date.now()
  const result = await call(teacher, 'assignments', {
    ...initialAssignment,
    classId: 1,
    title: 'F21',
    status: 'ASSIGNED',
    open: now + 60000,
    due: now + 120000,
    review: false,
    items: [{ pid: id, max: 10 }],
  })
  expect(result.statusCode, result.body).toBe(200)
  const aid = result.json().id
  expect(await find(id)).toBeUndefined()
  await db.q(sql`update assignments set data=data||'{"open":1}' where id=${aid}`)
  expect(await find(id)).toMatchObject({ practiceAllowed: false, classIds: [] })
  expect((await call(student, `problems/${id}/run`, request())).statusCode).toBe(403)
  await db.q(sql`update assignments set data=data||'{"due":2,"end":0}' where id=${aid}`)
  expect(await find(id)).toBeUndefined()
  await db.q(sql`update assignments set data=data||'{"review":true}' where id=${aid}`)
  expect(await find(id)).toMatchObject({ practiceAllowed: false })
  expect((await call(student, `problems/${id}/submissions`, { ...request(), aid })).statusCode).toBe(400)
})
