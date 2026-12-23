import { test, expect, beforeAll, afterAll } from 'vitest'
import { sql } from 'drizzle-orm'
import { api } from '../src/server/api'
import type { ClassData, ClassGradeRow } from '../src/shared/classes'
import { connect } from '../src/server/db'
import { initialAssignment } from '../src/shared/model'
import { claim, finish } from '../src/worker/queue'
const origin = 'http://localhost:5173'
const db = await connect(':memory:')
const app = await api(db, origin)
const password = 'MiniJudge@123'
function call(path: string, cookie = '', payload?: object) {
  return app.inject({
    method: payload ? 'POST' : 'GET',
    url: '/api/' + path,
    headers: { origin, cookie },
    payload,
  })
}
async function login(email: string, pw = password) {
  const r = await call('auth/login', '', { email, password: pw })
  expect(r.statusCode, r.body).toBe(200)
  return 'sid=' + r.cookies[0].value
}
let teacher: string
beforeAll(async () => {
  await db.init()
  teacher = await login('teacher@demo.vn')
}, 30000)
afterAll(async () => {
  await app.close()
  await db.close()
})
const body = () => ({ language: 'py', source: 'print(5)', request: crypto.randomUUID() })
test.each([1, 2])('held submissions refund only system errors with limit %i', async (limit) => {
  const student = await login('student@demo.vn')
  const now = Date.now()
  const created = await call('assignments', teacher, {
    ...initialAssignment,
    classId: 1,
    status: 'ASSIGNED',
    title: 'Held retry ' + limit,
    open: now + 10000,
    due: now + 60000,
    items: [{ pid: 1, max: 10 }],
    delay: true,
    limit,
  })
  const { id: aid } = created.json<{ id: number }>()
  expect(aid, created.body).toBeGreaterThan(0)
  await db.q(sql`update assignments set data=jsonb_set(data,'{open}','1') where id=${aid}`)
  const send = () => call('problems/1/submissions', student, { ...body(), aid, confirmLast: true })
  const checkUsed = async (expected: number) => {
    for (const path of ['data', 'classes/1']) {
      const data = (await call(path, student)).json<ClassData>()
      expect(data.attemptsUsed[aid]?.[1] ?? 0).toBe(expected)
      for (const j of data.jobs.filter((job) => job.aid === aid)) {
        expect(j.status).toBe('HELD')
        for (const key of ['verdict', 'score', 'results', 'progress']) expect(j).not.toHaveProperty(key)
      }
    }
  }
  expect((await send()).statusCode).toBe(202)
  await checkUsed(1)
  const first = await claim(db.q)
  await checkUsed(1)
  await finish(db.q, first, [], 'SYSTEM_ERROR')
  await checkUsed(0)
  for (let used = 1; used <= limit; used++) {
    expect((await send()).statusCode).toBe(202)
    const retry = await claim(db.q)
    await finish(db.q, retry, [], 'CE')
    await checkUsed(used)
  }
  expect((await send()).statusCode).toBe(409)
  const grades = await call('classes/1/grades', student)
  expect(grades.json<ClassGradeRow[]>().some((r) => r.assignmentId === aid)).toBe(false)
})
test('grade receipts track the latest attempt independently of the selected score', async () => {
  const student = await login('student@demo.vn')
  const { id: uid } = (await call('me', student)).json<{ id: number }>()
  const created = await call('assignments', teacher, {
    ...initialAssignment,
    classId: 1,
    status: 'ASSIGNED',
    title: 'Latest attempt',
    open: Date.now() + 10000,
    due: Date.now() + 60000,
    items: [{ pid: 1, max: 10 }],
    last: true,
  })
  const { id: aid } = created.json<{ id: number }>()
  expect(aid, created.body).toBeGreaterThan(0)
  await db.q(sql`update assignments set data=jsonb_set(data,'{open}','1') where id=${aid}`)
  const send = async () => {
    const res = await call('problems/1/submissions', student, { ...body(), aid })
    expect(res.statusCode, res.body).toBe(202)
  }
  const check = async (latestStatus: string, submissionId: number | null = null, score = 0) => {
    for (const actor of [teacher, student]) {
      const rows = (await call('classes/1/grades', actor)).json<ClassGradeRow[]>()
      const row = rows.find((r) => r.assignmentId === aid && r.studentId === uid)
      expect(row).toMatchObject({ total: score, items: [{ pid: 1, latestStatus, submissionId, score }] })
    }
  }
  await check('NONE')
  await send()
  await check('PENDING')
  const first = await claim(db.q)
  await check('RUNNING')
  await finish(db.q, first, [], 'SYSTEM_ERROR')
  await check('SYSTEM_ERROR')
  await send()
  const scored = await claim(db.q)
  await finish(
    db.q,
    scored,
    scored.snapshot.tests.map((t, i) => ({ hidden: !t.sample, index: i + 1, verdict: 'AC' })),
  )
  await check('GRADED', scored.id, 10)
  await send()
  await check('PENDING', scored.id, 10)
  const last = await claim(db.q)
  await check('RUNNING', scored.id, 10)
  await finish(db.q, last, [], 'CE')
  await check('GRADED', last.id, 0)
})
