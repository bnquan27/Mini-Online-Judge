import { beforeAll, afterAll, expect, test } from 'vitest'
import Fastify from 'fastify'
import rate from '@fastify/rate-limit'
import { sql } from 'drizzle-orm'
import { ZodError } from 'zod'
import { connect } from '../src/server/db'
import { registerClassRoutes } from '../src/server/class-routes'
import type { User } from '../src/shared/model'

const db = await connect(':memory:')
const app = Fastify()
const accounts: User[] = []
const input = {
  name: 'Lập trình',
  description: 'Bài tập',
  semester: null,
  visibility: 'DISCOVERABLE',
}
beforeAll(async () => {
  await db.init()
  for (const code of ['TEACH01', 'TEACH02', 'TEST01', 'TEST02', 'TEST03']) {
    const role = code.startsWith('TEACH') ? 'instructor' : 'student'
    const [u] = await db.q<User>(
      sql`insert into users(code,name,email,hash,role,status) values(${role === 'instructor' ? null : code},${code},${code.toLowerCase() + '@example.org'},'test',${role},'ACTIVE') returning id,code,name,email,role,status,temporary`,
    )
    accounts.push(u)
  }
  app.setErrorHandler((e: Error & { statusCode?: number }, _, res) =>
    res.status(e instanceof ZodError ? 400 : e.statusCode || 500).send({ message: e.message }),
  )
  await app.register(rate, { global: false })
  registerClassRoutes(app, db, async (req) => accounts[Number(req.headers.actor)])
  await app.ready()
}, 30000)
afterAll(async () => {
  await app.close()
  await db.close()
})
async function call(actor: number, path: string, payload?: object, expected = 200) {
  const r = await app.inject({
    url: '/api/' + path,
    method: payload ? 'POST' : 'GET',
    headers: { actor: String(actor) },
    payload,
  })
  expect(r.statusCode, r.body).toBe(expected)
  return r.json()
}
async function create(actor = 0, changes = {}) {
  const c = await call(actor, 'classes', { ...input, ...changes })
  expect(c.ownerId).toBe(accounts[actor].id)
  return 'classes/' + c.id
}
test('OWNER-01–07,09–11 · không gán, đổi hoặc mượn quyền chủ lớp', async () => {
  const a = await create(0, { code: 'OWN01' })
  const b = await create(1)
  for (let i = 1; i < 10; i++) await create()
  expect(await call(0, 'classes')).toHaveLength(10)
  expect((await call(1, 'classes')).map((x: { id: number }) => 'classes/' + x.id)).toEqual([b])
  expect((await call(0, a + '/members')).total).toBe(0)
  for (const key of ['ownerId', 'owner_id', 'instructorId']) {
    const payload = { ...input, [key]: accounts[1].id }
    await call(0, 'classes', payload, 400)
    await call(0, a + '/update', payload, 400)
  }
  await call(2, 'classes', input, 403)
  await call(1, a, undefined, 403)
  await call(1, a + '/invite', { code: 'TEST01' }, 403)
  await call(2, a + '/join', {})
  await call(1, a + '/members/' + accounts[2].id + '/approve', {}, 403)
  expect((await call(0, a + '/members?status=REQUESTED')).total).toBe(1)
  await call(0, 'classes', { ...input, code: 'own01' }, 409)
  expect(await call(0, 'classes')).toHaveLength(10)
})
test('B1–4 · xin và mời đồng thời, lọc và giữ một quan hệ sau khi rời và bị loại', async () => {
  const a = await create(0, { code: 'RACE1' })
  const member = a + '/members/' + accounts[3].id
  const answer = 'invitations/' + a.split('/')[1]
  const actions = await Promise.all([
    app.inject({
      url: '/api/' + a + '/join',
      method: 'POST',
      headers: { actor: '3' },
      payload: {},
    }),
    app.inject({
      url: '/api/' + a + '/invite',
      method: 'POST',
      headers: { actor: '0' },
      payload: { code: 'TEST02' },
    }),
  ])
  expect(actions.map((r) => r.statusCode).sort()).toEqual([200, 409])
  if (actions[0].statusCode === 200) await call(3, a + '/cancel', {})
  else await call(0, member + '/revoke', {})
  await call(3, a + '/join', {})
  await call(3, a + '/join', {}, 409)
  await call(0, member + '/reject', { reason: 'Sai học kỳ' })
  expect((await call(3, 'join-requests'))[0].reason).toBe('Sai học kỳ')
  expect((await call(3, a + '/join', {})).reason).toBeNull()
  await call(0, member + '/approve', {})
  await call(3, a + '/leave', {})
  await call(3, a + '/join', {})
  await call(0, member + '/approve', {})
  await call(0, member + '/remove', { reason: 'Đổi lớp' })
  await call(3, a + '/join', {}, 409)
  await call(0, a + '/invite', { email: 'test02@example.org' })
  await call(2, answer + '/accept', {}, 409)
  await call(3, answer + '/decline', {})
  await call(0, a + '/invite', { code: 'TEST02' })
  await call(3, answer + '/accept', {})
  expect(await call(0, a + '/members?pageSize=1&query=TEST02&status=ACTIVE')).toMatchObject({
    total: 1,
    items: [{ studentId: accounts[3].id, status: 'ACTIVE' }],
  })
  expect((await call(0, a + '/members')).total).toBe(1)
  await call(0, a + '/archive', {})
  await call(0, a + '/invite', { code: 'TEST03' }, 409)
  expect((await call(2, 'classes/search?query=RACE1')).total).toBe(0)
  expect((await call(3, 'classes')).some((c: { code: string }) => c.code === 'RACE1')).toBe(true)
})
test('B4/B7 · lớp ẩn, kiểm tra trước Excel không ghi và khớp cả hai định danh', async () => {
  const a = await create(0, { visibility: 'INVITE_ONLY', code: 'SECRET' })
  expect((await call(4, 'classes/search?query=SECRET')).total).toBe(0)
  await call(4, a + '/join', {}, 403)
  const rows = [
    { code: 'TEST03' },
    { email: 'test03@example.org' },
    { code: 'TEST01', email: 'test02@example.org' },
    { code: 'UNKNOWN' },
  ]
  const preview = await call(0, a + '/invite/preview', { rows })
  expect(preview.map((r: { message: string | null }) => !!r.message)).toEqual([
    false,
    true,
    true,
    true,
  ])
  expect((await call(0, a + '/members')).total).toBe(0)
  await call(0, a + '/invite', rows[2], 400)
  await call(0, a + '/invite', rows[0])
  await call(0, a + '/invite', rows[0], 409)
  expect((await call(4, 'invitations'))[0].classroom.code).toBe('SECRET')
})

test('B7 · giữ giới hạn 60 lời mời mỗi phút sau khi xem trước Excel', async () => {
  const path = await create()
  await db.q(sql`insert into users(code,name,email,hash,role,status)
    select 'ROW'||i,'Student '||i,'row'||i||'@example.org','test','student','ACTIVE'
    from generate_series(1,61) as i`)
  const rows = Array.from({ length: 61 }, (_, i) => ({ code: 'ROW' + (i + 1) }))
  const preview = await call(0, path + '/invite/preview', { rows })
  expect(preview.map((r: { message: string | null }) => r.message)).toEqual(rows.map(() => null))
  for (const [i, payload] of rows.entries()) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/' + path + '/invite',
      headers: { actor: '0' },
      remoteAddress: '192.0.2.1',
      payload,
    })
    expect(response.statusCode).toBe(i < 60 ? 200 : 429)
  }
  expect((await call(0, path + '/members?status=INVITED')).total).toBe(60)
})

test('B2 · sĩ số khớp với chi tiết lớp khi khóa rồi mở lại tài khoản', async () => {
  const path = await create(0, { code: 'COUNT01' })
  await call(2, path + '/join', {})
  await call(0, path + '/members/' + accounts[2].id + '/approve', {})
  try {
    for (const status of ['LOCKED', 'ACTIVE']) {
      await db.q(sql`update users set status=${status} where id=${accounts[2].id}`)
      const count = status === 'ACTIVE' ? 1 : 0
      const summary = (await call(0, 'classes')).find((c: { code: string }) => c.code === 'COUNT01')
      expect((await call(0, path)).classroom.memberCount).toBe(count)
      expect(summary.memberCount).toBe(count)
      expect((await call(0, path + '/members?status=ACTIVE')).total).toBe(count)
    }
  } finally {
    await db.q(sql`update users set status='ACTIVE' where id=${accounts[2].id}`)
  }
})
