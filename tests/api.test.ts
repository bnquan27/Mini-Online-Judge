import { test, expect, beforeAll, afterAll } from 'vitest'
import { sql } from 'drizzle-orm'
import { api } from '../src/server/api'
import { connect } from '../src/server/db'
import {
  initialProblem,
  initialAssignment,
  chosen,
  phase,
  published,
  type Job,
} from '../src/shared/model'
import { claim, finish, reap, evaluate, matches } from '../src/worker/queue'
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
let student: string, teacher: string
beforeAll(async () => {
  await db.init()
  student = await login('student@demo.vn')
  teacher = await login('teacher@demo.vn')
}, 30000)
afterAll(async () => {
  await app.close()
  await db.close()
})
const body = () => ({ language: 'py', source: 'print(5)', request: crypto.randomUUID() })
test('approval, roles, revocation, reset, CSRF', async () => {
  const info = { email: 'new@example.org', name: 'Test User', code: '00003' }
  const reg = await call('auth/register', '', { ...info, password, role: 'instructor' })
  const pending = 'sid=' + reg.cookies[0].value
  expect((await call('data', pending)).statusCode).toBe(403)
  const me = (await call('me', pending)).json()
  expect(me.role).toBe('student')
  expect((await call('users', student, { ...me, action: 'approve' })).statusCode).toBe(403)
  expect((await call('users', teacher, { ...me, action: 'approve' })).statusCode).toBe(200)
  expect((await call('data', pending)).statusCode).toBe(200)
  const { temp } = (await call('users', teacher, { ...me, action: 'reset' })).json()
  expect((await call('data', pending)).statusCode).toBe(401)
  const token = await login(info.email, temp)
  expect((await call('data', token)).statusCode).toBe(403)
  expect((await call('password', token, { old: temp, password })).statusCode).toBe(200)
  const fresh = await login(info.email)
  await call('users', teacher, { ...me, action: 'lock' })
  expect((await call('data', fresh)).statusCode).toBe(401)
  expect(
    (await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: student } }))
      .statusCode,
  ).toBe(403)
})
test('run, deduplication, isolation, reaping and late writes', async () => {
  const request = body()
  const r = await call('problems/1/run', student, request)
  expect(r.statusCode, r.body).toBe(202)
  expect((await call('problems/1/run', student, request)).json()).toEqual(r.json())
  const j = await claim(db.q)
  expect(j.snapshot.tests).toHaveLength(1)
  expect((await call('data', student)).json().jobs).toHaveLength(0)
  await db.q(sql`update submissions set lease=now()-interval '1 minute'`)
  expect(await reap(db.q)).toHaveLength(1)
  await finish(db.q, j, [], 'CE')
  expect((await call('submissions/' + j.id, student)).json().verdict).toBe('SYSTEM_ERROR')
  const own = await call('problems/1/submissions', teacher, body())
  expect((await call('submissions/' + own.json().id, student)).statusCode).toBe(403)
  await finish(db.q, await claim(db.q), [], 'CE')
})
test('weighted scores, privacy, late penalty, concurrency and embargo', async () => {
  const p = {
    ...initialProblem,
    slug: 'private',
    title: 'Private',
    statement: 'Example',
    status: 'PRIVATE',
    tests: [
      { input: 'sample', expected: 'ok', sample: true, weight: 12 },
      { input: 'SECRET', expected: 'SECRET', sample: false, weight: 8 },
    ],
  }
  const { id: pid } = (await call('problems', teacher, p)).json()
  expect(pid).toBeTruthy()
  const path = 'problems/' + pid + '/submissions'
  expect((await call(path, student, body())).statusCode).toBe(403)
  const now = Date.now(),
    a = {
      ...initialAssignment,
      title: 'Lab',
      status: 'ASSIGNED',
      open: now - 20000,
      due: now - 10000,
      end: now + 60000,
      limit: 1,
      delay: true,
      rank: true,
      live: true,
      items: [{ pid, max: 5 }],
    }
  const { id: aid } = (await call('assignments', teacher, a)).json()
  expect(aid).toBeTruthy()
  const submit = () => call(path, student, { ...body(), aid, confirmLate: true, confirmLast: true })
  const results = await Promise.all([submit(), submit()])
  expect(results.map((r) => r.statusCode).sort()).toEqual([202, 409])
  const j = await claim(db.q)
  const tests = [
    { index: 1, hidden: false, verdict: 'AC' },
    { index: 2, hidden: true, verdict: 'WA', stdout: 'SECRET' },
  ]
  await finish(db.q, j, tests)
  const url = 'submissions/' + j.id
  const detail = (await call(url, teacher)).json()
  expect(detail.score).toBeCloseTo(2.4)
  expect(detail.results[1]).toEqual({ index: 2, hidden: true, verdict: 'WA' })
  expect((await call(url, student)).json().status).toBe('HELD')
  const response = await call('data', student)
  expect(response.body).not.toContain('SECRET')
  expect(response.json().ranks[aid]).toBeUndefined()
  expect(response.json().jobs[0]).not.toHaveProperty('score')
  expect((await call('problems', teacher, { ...p, id: pid, time: 200 })).statusCode).toBe(400)
  expect((await call('problems', teacher, { ...p, id: pid, status: 'ARCHIVED' })).statusCode).toBe(400)
  await db.q(
    sql`update assignments set data=jsonb_set(data,'{end}',to_jsonb(${now - 1}::bigint)) where id=${aid}`,
  )
  expect((await call(url, student)).json().score).toBeCloseTo(2.4)
  expect((await call(url, student)).body).not.toContain('SECRET')
  expect((await submit()).statusCode).toBe(400)
  const ranks = (await call('data', student)).json().ranks[aid]
  expect(ranks[0].name).toMatch(/^Ẩn danh /)
  expect(Object.keys(ranks[0]).sort()).toEqual(['name', 'rank', 'self', 'values'])
  expect(ranks[0].values[0]).toBeCloseTo(2.4)
  expect((await call('data', student)).json().ranks[aid][0].name).toBe(ranks[0].name)
})
test('opening, on-time, late and closed boundaries', () => {
  const a = {
    ...initialAssignment,
    status: 'ASSIGNED' as const,
    open: 100,
    due: 200,
    end: 300,
    delay: true,
  }
  expect([99, 100, 199, 200, 299, 300].map((t) => phase(a, t))).toEqual([
    'Sắp mở',
    'Đang mở',
    'Đang mở',
    'Nộp muộn',
    'Nộp muộn',
    'Đã đóng',
  ])
  expect(published(a, 299)).toBe(false)
  expect(published(a, 300)).toBe(true)
})
test('infrastructure errors release the attempt and do not grade practice', async () => {
  const now = Date.now()
  const a = {
    ...initialAssignment,
    status: 'ASSIGNED',
    title: 'Retry',
    open: now - 1000,
    due: now + 60000,
    items: [{ pid: 1, max: 10 }],
    limit: 1,
  }
  const { id: aid } = (await call('assignments', teacher, a)).json()
  const send = () => call('problems/1/submissions', student, { ...body(), aid, confirmLast: true })
  expect((await send()).statusCode).toBe(202)
  const j = await claim(db.q)
  await finish(db.q, j, [], 'SYSTEM_ERROR')
  expect((await call('submissions/' + j.id, student)).json().score).toBeNull()
  expect((await send()).statusCode).toBe(202)
  const retry = await claim(db.q)
  await finish(
    db.q,
    retry,
    retry.snapshot.tests.map((t, i) => ({ hidden: !t.sample, index: i + 1, verdict: 'AC' })),
  )
  expect((await call('submissions/' + retry.id, student)).json().score).toBe(10)
  expect((await send()).statusCode).toBe(409)
})
test('selection by receipt order, weight zero and checkers', () => {
  const jobs = [
    { id: 1, score: 8 },
    { id: 3, score: 0 },
    { id: 2, score: 8 },
  ] as Job[]
  expect(chosen(jobs, false).id).toBe(1)
  expect(chosen(jobs, true).id).toBe(3)
  expect(matches('1   2\n', '1 2', false)).toBe(true)
  expect(matches('1\n', '1', true)).toBe(false)
  expect(
    evaluate({ snapshot: { tests: [{ weight: 0 }, { weight: 1 }] }, maximum: 5, penalty: 0 } as Job, [
      { index: 1, hidden: false, verdict: 'WA' },
      { index: 2, hidden: true, verdict: 'AC' },
    ]),
  ).toEqual({ score: 5, verdict: 'AC' })
})
