import { test, expect, beforeAll, afterAll } from 'vitest'
import { sql } from 'drizzle-orm'
import { api } from '../src/server/api'
import type { ClassData, ClassGradeRow } from '../src/shared/classes'
import { connect } from '../src/server/db'
import {
  initialProblem,
  problem,
  type Problem,
  initialAssignment,
  chosen,
  scoreChange,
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
test('Vietnamese LeetCode samples keep teacher edits and hide grading cases', async () => {
  const samples = async (cookie: string) => {
    const { problems } = (await call('data', cookie)).json<{ problems: Problem[] }>()
    return problems.filter((p) => p.slug.startsWith('lc-'))
  }
  const bank = await samples(teacher)
  expect(bank).toHaveLength(300)
  expect(new Set(bank.map((p) => p.slug.split('-')[1])).size).toBe(300)
  for (const p of bank) {
    problem.parse(p)
    expect(p.status).toBe('PUBLIC')
    expect(p.statement).toMatch(/### Input[\s\S]+### Output[\s\S]+### Ràng buộc/)
    expect(p.tests.filter((t) => !t.sample)).toHaveLength(5)
    expect(new Set(p.tests.map((t) => t.input)).size).toBe(p.tests.length)
    expect(
      p.tests.every((t) => t.weight > 0 && (t.input || t.emptyInput) && (t.expected || t.emptyOutput)),
    ).toBe(true)
  }
  const visible = await samples(student)
  expect(visible).toHaveLength(300)
  expect(visible.flatMap((p) => p.tests)).toHaveLength(746)
  expect(visible.every((p) => p.tests.length >= 2 && p.tests.every((t) => t.sample))).toBe(true)
  const first = bank[0]
  const title = 'Đề đã chỉnh sửa'
  expect((await call('problems', teacher, { ...first, title })).statusCode).toBe(200)
  await db.init()
  const again = await samples(teacher)
  expect(again).toHaveLength(300)
  expect(again.find((p) => p.slug === first.slug)).toMatchObject({ id: first.id, title })
})

test('registration identifies conflicting and invalid fields', async () => {
  const user = {
    role: 'student',
    code: 'unique-id',
    name: 'Test User',
    email: 'unique@example.org',
    password,
  }
  for (const [field, value, status] of [
    ['code', '00123', 409],
    ['email', 'STUDENT@demo.vn', 409],
    ['name', '  ', 400],
    ['password', 'short', 400],
    ['email', 'invalid', 400],
  ] as const) {
    const response = await call('auth/register', '', { ...user, [field]: value })
    expect(response.statusCode).toBe(status)
    expect(response.json().field).toBe(field)
    expect(response.cookies).toHaveLength(0)
  }
})

test('publishing requires separate confirmation for empty stdin and stdout', async () => {
  const sample = { input: '', expected: '', sample: true, weight: 1 }
  const hidden = { input: '0', expected: '0', sample: false, weight: 1 }
  const p = { ...initialProblem, slug: 'empty-data', title: 'Empty', statement: 'Empty' }
  const draft = await call('problems', teacher, { ...p, tests: [sample, hidden] })
  expect(draft.statusCode).toBe(200)
  const publish = (flags: object) =>
    call('problems', teacher, {
      ...p,
      id: draft.json().id,
      status: 'PRIVATE',
      tests: [{ ...sample, ...flags }, hidden],
    })
  expect((await publish({})).statusCode).toBe(400)
  expect((await publish({ emptyInput: true })).statusCode).toBe(400)
  expect((await publish({ emptyOutput: true })).statusCode).toBe(400)
  expect((await publish({ emptyInput: true, emptyOutput: true })).statusCode).toBe(200)
})

test('existing published empty cases keep their meaning when changing visibility', async () => {
  const problem = {
    ...initialProblem,
    slug: 'legacy-empty',
    title: 'Legacy',
    statement: 'Copy',
    status: 'PUBLIC',
    tests: [
      { input: '', expected: '', sample: true, weight: 1 },
      { input: 'a', expected: 'a', sample: false, weight: 1 },
    ],
  }
  await db.q(
    sql`insert into problems(slug,data,owner_id) select ${problem.slug},${JSON.stringify(problem)},owner_id from classes where code='LEGACY'`,
  )
  const { problems } = (await call('data', teacher)).json()
  const legacy = problems.find((p: typeof problem) => p.slug === problem.slug)
  expect(legacy.tests[0]).toMatchObject({ emptyInput: true, emptyOutput: true })
  expect((await call('problems', teacher, { ...legacy, status: 'PRIVATE' })).statusCode).toBe(200)
})

test('immediate registration, no global admin, temporary credentials, lock and CSRF', async () => {
  const info = { email: 'new@example.org', name: 'Test User', code: '00003' }
  const reg = await call('auth/register', '', { ...info, password, role: 'student' })
  const token = 'sid=' + reg.cookies[0].value
  const me = (await call('me', token)).json()
  expect(me).toMatchObject({ role: 'student', status: 'ACTIVE', code: '00003' })
  expect((await call('data', token)).json()).toMatchObject({ classes: [], assignments: [], users: [] })
  expect((await call('profile', token, { role: 'instructor' })).statusCode).toBe(400)
  expect((await call('users', teacher, { ...me, action: 'reset' })).statusCode).toBe(404)
  await db.q(sql`update users set temporary=true where id=${me.id}`)
  expect((await call('data', token)).statusCode).toBe(403)
  expect((await call('password', token, { old: password, password: 'changed123' })).statusCode).toBe(200)
  expect((await call('me', token)).statusCode).toBe(401)
  const fresh = await login(info.email, 'changed123')
  await db.q(sql`update users set status='LOCKED' where id=${me.id}`)
  expect((await call('data', fresh)).statusCode).toBe(401)
  expect(
    (await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: student } })).statusCode,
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
  const { id: aid } = (await call('assignments', teacher, { ...a, classId: 1 })).json()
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
  const { id: aid } = (await call('assignments', teacher, { ...a, classId: 1 })).json()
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
test.each([1, 2])('held submissions refund only system errors with limit %i', async (limit) => {
  const student = await login('student@demo.vn')
  const now = Date.now()
  const created = await call('assignments', teacher, {
    ...initialAssignment,
    classId: 1,
    status: 'ASSIGNED',
    title: 'Held retry ' + limit,
    open: now - 1000,
    due: now + 60000,
    items: [{ pid: 1, max: 10 }],
    delay: true,
    limit,
  })
  const { id: aid } = created.json<{ id: number }>()
  expect(aid, created.body).toBeGreaterThan(0)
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
test('score change compares earlier graded submissions in the same context only', () => {
  const job = {
    id: 8,
    uid: 1,
    pid: 2,
    aid: 3,
    kind: 'SUBMIT',
    status: 'DONE',
    score: 2.4,
  } as Job
  const other = { ...job, id: 1, score: 10 }
  const unrelated = [
    { ...other, uid: 4 },
    { ...other, pid: 4 },
    { ...other, aid: 4 },
    { ...other, aid: null },
    { ...other, id: 9 },
    { ...other, kind: 'RUN' },
    { ...other, score: undefined },
    job,
  ]
  expect(scoreChange(job, unrelated)).toBeUndefined()
  const jobs = [...unrelated, { ...other, score: 4 }, { ...other, id: 7, score: 0 }]
  expect(scoreChange(job, jobs)).toBe(-1.6)
  expect(scoreChange({ ...job, score: 4 }, jobs)).toBe(0)
  expect(scoreChange({ ...job, score: 5 }, jobs)).toBe(1)
  expect(scoreChange({ ...job, score: undefined, status: 'HELD' }, jobs)).toBeUndefined()
  expect(scoreChange({ ...job, kind: 'RUN' }, jobs)).toBeUndefined()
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
