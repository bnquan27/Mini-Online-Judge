import { test, expect } from 'vitest'
import { sql } from 'drizzle-orm'
import { api } from '../src/server/api'
import { connect } from '../src/server/db'
import { initialAssignment, type Problem } from '../src/shared/model'

test('two instructors, private problems, assignment isolation and revoked membership', async () => {
  const db = await connect(':memory:')
  const origin = 'http://localhost:5173'
  const app = await api(db, origin)
  const call = (path: string, cookie = '', payload?: object) =>
    app.inject({
      url: '/api/' + path,
      headers: { origin, cookie },
      method: payload ? 'POST' : 'GET',
      payload,
    })
  const password = 'MiniJudge@123'
  async function session(email: string) {
    const res = await call('auth/login', '', { email, password })
    expect(res.statusCode).toBe(200)
    return 'sid=' + res.cookies[0].value
  }
  try {
    await db.init()
    const a = await session('teacher@demo.vn'),
      s = await session('student@demo.vn')
    const info = { role: 'instructor', email: 'other@test.vn', name: 'Other teacher', password }
    expect((await call('auth/register', '', { ...info, ownerId: 1 })).statusCode).toBe(400)
    expect((await call('auth/register', '', { ...info, role: 'student' })).statusCode).toBe(400)
    const reg = await call('auth/register', '', info)
    expect(reg.statusCode).toBe(200)
    const b = 'sid=' + reg.cookies[0].value
    const owner = (await call('me', b)).json()
    expect(owner).toMatchObject({ code: null, role: 'instructor', status: 'ACTIVE' })
    const bank = (await call('data', b)).json()
    expect(bank).toMatchObject({ classes: [], users: [], assignments: [], jobs: [] })
    expect(bank.problems.every((p: Problem) => p.tests.every((t) => t.sample))).toBe(true)
    const p = (await call('data', a)).json().problems[0]
    expect((await call('problems', b, p)).statusCode).toBe(403)
    expect((await call('problems', a, { ...p, status: 'PRIVATE' })).statusCode).toBe(200)
    const [{ id: other }] = await db.q<{ id: number }>(
      sql`insert into classes(name,code,owner_id) values('Other class','OTHER',${owner.id}) returning id`,
    )
    await db.q(
      sql`insert into class_members(class_id,student_id,status) select ${other},id,'INVITED' from users where role='student'`,
    )
    expect((await call('data', s)).json()).toMatchObject({ invitationCount: 1, requestCount: 0 })
    expect((await call(`classes/${other}/grades`, s)).statusCode).toBe(403)
    await db.q(sql`update class_members set status='REQUESTED' where class_id=${other}`)
    expect((await call('data', b)).json().requestCount).toBe(1)
    expect((await call('data', a)).json().requestCount).toBe(0)
    await expect(db.q(sql`update classes set owner_id=${owner.id} where id=1`)).rejects.toThrow()
    const task = {
      ...initialAssignment,
      title: 'Hidden task',
      classId: 1,
      items: [{ pid: p.id, max: 10 }],
      status: 'ASSIGNED',
      open: Date.now() + 10000,
      due: Date.now() + 60000,
      rank: true,
      live: true,
    }
    expect((await call('assignments', b, task)).statusCode).toBe(403)
    expect((await call('assignments', b, { ...task, classId: other })).statusCode).toBe(403)
    const result = await call('assignments', a, task)
    expect(result.statusCode, result.body).toBe(200)
    const aid = result.json().id
    await db.q(sql`update assignments set data=jsonb_set(data,'{open}','1') where id=${aid}`)
    for (const endpoint of ['assignments', 'grades', 'ranking'])
      expect((await call(`classes/1/${endpoint}`, b)).statusCode).toBe(403)
    expect((await call('data', b)).json().problems.some((x: Problem) => x.id === p.id)).toBe(false)
    const req = () => ({ language: 'py', source: 'print(10)', request: crypto.randomUUID() })
    const path = `problems/${p.id}/`
    expect((await call(path + 'run', b, { ...req(), sample: 0 })).statusCode).toBe(403)
    const submission = await call(path + 'submissions', s, { ...req(), aid })
    expect(submission.statusCode).toBe(202)
    const detail = 'submissions/' + submission.json().id
    expect((await call(detail, a)).statusCode).toBe(200)
    expect((await call(detail, s)).json().classId).toBe(1)
    expect((await call(detail, b)).statusCode).toBe(403)
    await db.q(sql`update submissions set status='DONE',score=7 where aid=${aid}`)
    for (const sid of [a, s])
      expect((await call('classes/1/grades', sid)).json()).toMatchObject([{ assignmentId: aid, total: 7 }])
    await db.q(sql`update class_members set status='REMOVED' where class_id=1`)
    expect((await call(detail, s)).statusCode).toBe(403)
    expect((await call('data', s)).json()).toMatchObject({ assignments: [], jobs: [] })
    for (const action of ['run', 'submissions'])
      expect((await call(path + action, s, { ...req(), aid, sample: 0 })).statusCode).toBe(403)
    await db.q(sql`update class_members set status='ACTIVE' where class_id=1`)
    await db.q(sql`update classes set status='ARCHIVED' where id=1`)
    expect((await call(path + 'submissions', s, { ...req(), aid })).statusCode).toBe(403)
    expect((await call(detail, s)).statusCode).toBe(200)
  } finally {
    await app.close()
    await db.close()
  }
}, 30000)
