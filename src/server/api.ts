import { languages } from '../shared/languages'
import Fastify, { type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import rate from '@fastify/rate-limit'
import files from '@fastify/static'
import { resolve } from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import { hash, verify } from 'argon2'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { problem, assignment, closesAt, requestByteLimit, type User, type Job } from '../shared/model'
import { changeWindow, windowAction } from './window'
import {
  catalog,
  check,
  columns,
  data,
  deleteDraft,
  requirePractice,
  saveAssignment,
  saveProblem,
  teacher,
  visible,
} from './domain'
import type { DB } from './db'
import { registration, profileUpdate, password, email as emailSchema } from '../shared/accounts'
import { requireClassAccess, requireOpenClass } from './access'
import { getClassData, gradeRows } from './domain'
import { registerClassRoutes } from './class-routes'
import { announce, announcement, inbox, inboxQuery, markRead } from './notices'
const digest = (s = '') => createHash('sha256').update(s).digest('hex')
const submission = z.object({
  request: z.uuid(),
  language: z.enum(languages),
  source: z.string().min(1).max(65536),
  aid: z.int().positive().optional(),
  input: z.string().max(65536).optional(),
  sample: z.int().nonnegative().optional(),
  confirmLate: z.boolean().optional(),
  confirmLast: z.boolean().optional(),
})
export async function api(db: DB, origin = process.env.ORIGIN || 'http://localhost:5173') {
  const app = Fastify({ bodyLimit: requestByteLimit })
  await app.register(cookie)
  await app.register(rate, { global: false })
  const limited = { config: { rateLimit: { max: 15, timeWindow: 60000 } } }
  const { q } = db
  app.addHook('onRequest', async (req, res) => {
    res.header('Cache-Control', 'no-store')
    if (req.method === 'POST' || req.method === 'DELETE')
      check(req.headers.origin === origin, 'Nguồn yêu cầu không hợp lệ.')
  })
  type ApiError = Error & { statusCode?: number; cause?: { code?: string; constraint?: string } }
  app.setErrorHandler((err: ApiError, req, res) => {
    if (req.routeOptions.url === '/api/auth/register') {
      if (err instanceof z.ZodError) {
        const messages = {
          code: 'Mã số sinh viên gồm 1–30 chữ cái, chữ số, dấu gạch ngang hoặc gạch dưới.',
          name: 'Họ và tên cần từ 2 đến 100 ký tự.',
          email: 'Email không hợp lệ.',
          password: 'Mật khẩu cần từ 8 đến 128 ký tự.',
        }
        const field = err.issues[0].path[0] as keyof typeof messages
        if (messages[field]) return res.code(400).send({ field, message: messages[field] })
      }
      if (err.cause?.code === '23505') {
        if (['users_code_key', 'users_normal_code'].includes(err.cause.constraint || ''))
          return res.code(409).send({ field: 'code', message: 'Mã số sinh viên đã được sử dụng.' })
        if (['users_email_key', 'users_normal_email'].includes(err.cause.constraint || ''))
          return res.code(409).send({ field: 'email', message: 'Email đã được sử dụng.' })
      }
    }
    if (err instanceof z.ZodError) {
      const field = err.issues[0].path.join('.')
      const name = req.routeOptions.url === '/api/assignments' ? 'Tên bài thực hành' : 'Tên đề'
      const message = field === 'slug' ? 'Mã đề: nhập chữ thường, số hoặc dấu gạch ngang.'
        : field === 'title' ? `Kiểm tra lại trường ${name}.` : 'Kiểm tra lại trường ' + field
      return res.code(400).send({ message })
    }
    if (err.cause?.code === '23505')
      return res.code(409).send({ message: 'Trùng mã, email hoặc còn bài đang chấm.' })
    if (!err.statusCode) console.error(err.name, req.routeOptions.url)
    res.code(err.statusCode || 500).send({
      message:
        err.statusCode === 429
          ? 'Quá nhiều yêu cầu. Hãy thử lại sau một phút.'
          : err.statusCode
            ? err.message
            : 'Lỗi máy chủ. Vui lòng thử lại.',
    })
  })
  async function current(req: FastifyRequest, scope = 'active') {
    const [user] = await q<User>(
      sql`select ${columns} from users where id=(select uid from sessions where token=${digest(req.cookies.sid)} and expires>now())`,
    )
    check(user && user.status !== 'LOCKED', 'Phiên đã hết hạn. Hãy đăng nhập lại.', 401)
    if (scope !== 'account') check(user.status === 'ACTIVE' && !user.temporary)
    if (scope === 'teacher') check(teacher(user))
    return user
  }
  app.get('/api/me', (req) => current(req, 'account'))
  for (const prepare of [true, false])
    app.post(
      prepare ? '/api/completions/prepare' : '/api/completions',
      {
        bodyLimit: 512 * 1024,
        config: {
          rateLimit: { max: 180, timeWindow: 60000, keyGenerator: (req) => digest(req.cookies.sid) },
        },
      },
      async (req) => {
        const user = await current(req)
        const body = prepare
          ? { language: z.object({ language: z.enum(languages) }).parse(req.body).language, prepare: true }
          : z
              .object({
                language: z.enum(languages),
                source: z.string().max(65536),
                line: z.int().nonnegative(),
                character: z.int().nonnegative(),
              })
              .parse(req.body)
        if ('source' in body && body.source !== undefined) {
          const line = body.source.split('\n')[body.line]
          check(line !== undefined && body.character <= line.length, 'Vị trí con trỏ không hợp lệ.', 400)
        }
        const url = process.env.LSP_URL
        check(url, 'Chưa bật máy chủ ngôn ngữ.', 503)
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, uid: user.id }),
          signal: AbortSignal.timeout(31000),
        }).catch(() => null)
        check(response?.ok, 'Máy chủ ngôn ngữ chưa sẵn sàng.', 503)
        return response.json()
      },
    )
  for (const mode of ['login', 'register']) {
    app.post('/api/auth/' + mode, limited, async (req, res) => {
      const { email, password: pw } = z.object({ email: emailSchema, password }).parse(req.body)
      if (mode === 'register') {
        const { code, name, role } = registration.parse(req.body)
        await q(
          sql`insert into users(code,name,email,role,status,hash) values(${code},${name},${email},${role},'ACTIVE',${await hash(pw)})`,
        )
      }
      const [user] = await q<User & { hash: string }>(sql`select * from users where email=${email}`)
      check(user && (await verify(user.hash, pw)), 'Email hoặc mật khẩu chưa đúng.', 400)
      check(user.status !== 'LOCKED', 'Tài khoản đã khóa. Hãy liên hệ giảng viên.')
      const token = randomBytes(32).toString('hex')
      await q(
        sql`insert into sessions(token,uid) select ${digest(token)},id from users where id=${user.id} and hash=${user.hash}`,
      )
      res.setCookie('sid', token, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: !['localhost', '127.0.0.1'].includes(new URL(origin).hostname),
        maxAge: 604800,
      })
      return { ok: true }
    })
  }
  app.post('/api/auth/logout', async (req, res) => {
    await q(sql`delete from sessions where token=${digest(req.cookies.sid)}`)
    res.clearCookie('sid', { path: '/' })
    return { ok: true }
  })
  app.post('/api/password', limited, async (req, res) => {
    const u = await current(req, 'account')
    const body = z.object({ old: password, password }).parse(req.body)
    const [row] = await q<{ hash: string }>(sql`select hash from users where id=${u.id}`)
    check(
      u.status === 'ACTIVE' && body.old !== body.password && (await verify(row.hash, body.old)),
      'Kiểm tra mật khẩu cũ và chọn mật khẩu mới khác.',
      400,
    )
    await db.transaction(async (run) => {
      check(
        (
          await run(
            sql`update users set hash=${await hash(body.password)},temporary=false where id=${u.id} and hash=${row.hash} returning id`,
          )
        ).length,
      )
      await run(sql`delete from sessions where uid=${u.id}`)
    })
    res.clearCookie('sid', { path: '/' })
    return { ok: true }
  })
  app.post('/api/profile', async (req) => {
    const u = await current(req, 'account')
    check(!u.temporary)
    const body = profileUpdate.parse(req.body)
    await q(
      sql`update users set email=coalesce(${body.email ?? null},email),name=coalesce(${body.name ?? null},name) where id=${u.id} and status='ACTIVE' and not temporary`,
    )
    return { ok: true }
  })
  for (const resource of ['assignments', 'grades', 'ranking']) {
    app.get<{ Params: { id: string } }>('/api/classes/:id/' + resource, async (req) => {
      const user = await current(req)
      const result = await getClassData(q, user, z.coerce.number().int().positive().parse(req.params.id))
      if (resource === 'grades') return gradeRows(result, user)
      return resource === 'ranking' ? result.ranks : result.assignments
    })
  }
  registerClassRoutes(app, db, current)
  app.post<{ Params: { id: string } }>('/api/classes/:id/notifications', limited, async (req) => {
    const user = await current(req)
    const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id)
    const message = announcement.parse(req.body)
    return db.transaction((run) => announce(run, user, id, message))
  })
  app.get('/api/notifications', async (req) => inbox(q, (await current(req)).id, inboxQuery.parse(req.query)))
  app.post('/api/notifications/read-all', async (req) => markRead(q, (await current(req)).id, undefined, inboxQuery.parse(req.query).classId))
  app.post<{ Params: { id: string } }>('/api/notifications/:id/read', async (req) => {
    const user = await current(req)
    return markRead(q, user.id, z.coerce.number().int().positive().max(2147483647).parse(req.params.id))
  })
  app.get('/api/data', async (req) => data(q, await current(req)))
  for (const resource of ['problems', 'assignments'] as const) {
    app.delete<{ Params: { id: string } }>(`/api/${resource}/:id`, async (req) => {
      const user = await current(req, 'teacher')
      check(/^[1-9]\d{0,8}$/.test(req.params.id), 'Mã không hợp lệ.', 400)
      return db.transaction((run) => deleteDraft(run, user, resource, Number(req.params.id)))
    })
  }
  app.post('/api/problems', async (req) => {
    const user = await current(req, 'teacher')
    return db.transaction((run) => saveProblem(run, user, problem.parse(req.body)))
  })
  app.post('/api/assignments', async (req) => {
    const user = await current(req, 'teacher')
    return db.transaction((run) => saveAssignment(run, user, assignment.parse(req.body)))
  })
  for (const action of ['close', 'reopen'] as const) {
    app.post<{ Params: { id: string } }>(`/api/assignments/:id/${action}`, async (req) => {
      const user = await current(req, 'teacher')
      const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id)
      const change = windowAction.parse({ action, payload: req.body })
      return db.transaction((run) => changeWindow(run, user, id, change))
    })
  }
  app.get<{ Params: { id: string } }>('/api/submissions/:id', async (req) => {
    const u = await current(req)
    check(/^[0-9]{1,9}$/.test(req.params.id))
    const [j] = await q<Job>(
      sql`select s.*,u.name,p.data->>'title' title from submissions s join users u on u.id=uid join problems p on p.id=pid where s.id=${Number(req.params.id) || 0}`,
    )
    check(j && (j.uid === u.id || (j.aid && teacher(u))))
    const a = j.aid ? (await catalog(q)).assignments.find((a) => a.id === j.aid) : undefined
    if (j.aid) {
      check(a)
      await requireClassAccess(q, u, a.classId)
    } else await requirePractice(q, u, j.pid)
    return { ...visible(j, a, teacher(u), true), classId: a?.classId ?? null }
  })
  for (const kind of ['RUN', 'SUBMIT']) {
    app.post<{ Params: { id: string } }>(
      '/api/problems/:id/' + (kind === 'RUN' ? 'run' : 'submissions'),
      {
        config: {
          rateLimit: { max: 10, timeWindow: 60000, keyGenerator: (req) => digest(req.cookies.sid) },
        },
      },
      async (req, res) => {
        const created = Date.now(),
          u = await current(req),
          b = submission.parse(req.body)
        check(
          b.source.trim() &&
            Buffer.byteLength(b.source) <= 65536 &&
            Buffer.byteLength(b.input || '') <= 65536 &&
            !b.source.includes('\0') &&
            !b.input?.includes('\0'),
          'Mã hoặc Input không hợp lệ. Giới hạn 64 KB.',
          400,
        )
        const result = await db.transaction(async (run) => {
          const [prior] = await run<{ id: number; pid: number; aid: number | null; kind: string }>(
            sql`select id,pid,aid,kind from submissions where uid=${u.id} and request=${b.request}`,
          )
          if (prior)
            check(
              prior.pid === Number(req.params.id) && prior.aid === (b.aid ?? null) && prior.kind === kind,
              'Trùng yêu cầu khác ngữ cảnh.',
              409,
            )
          const [count] = await run<{ n: number }>(
            sql`select count(*)::int n from submissions where uid=${u.id} and created>${created - 60000}`,
          )
          const { problems, assignments } = await catalog(run)
          const p = problems.find((x) => x.id === Number(req.params.id))
          check(p && p.status !== 'ARCHIVED')
          const a = assignments.find((x) => x.id === b.aid)
          const item = a?.items.find((i) => i.pid === p.id)
          if (b.aid) {
            check(a && item && a.status === 'ASSIGNED' && created >= a.open)
            check(!teacher(u))
            await requireOpenClass(run, u, a.classId)
          } else await requirePractice(run, u, p.id)
          if (prior) return { id: prior.id }
          check(count.n < 10, 'Quá nhiều lượt nộp.', 429)
          if (a) check(created < closesAt(a), 'Đã hết hạn. Mã của bạn vẫn được giữ.', 400)
          check(
            p.languages.includes(b.language) && (!item?.language || item.language === b.language),
            'Hãy dùng ngôn ngữ giảng viên đã chỉ định.',
            400,
          )
          const late = !!a && created >= a.due
          if (kind === 'RUN') {
            const test =
              b.input !== undefined
                ? { input: b.input, expected: '', weight: 1, sample: true, custom: true }
                : p.tests.filter((t) => t.sample)[b.sample ?? 0]
            check(test, 'Chọn mẫu hoặc nhập Input.', 400)
            p.tests = [test]
          } else {
            check(
              p.tests.some((t) => t.weight),
              'Cần test có trọng số dương.',
              400,
            )
            check(!late || b.confirmLate, 'Đã qua hạn. Xác nhận nộp muộn.', 409)
            if (a?.limit) {
              const used = await run(
                sql`select id from submissions where uid=${u.id} and pid=${p.id} and aid=${a.id} and kind='SUBMIT' and verdict is distinct from 'SYSTEM_ERROR'`,
              )
              check(used.length < a.limit, 'Bạn đã hết lượt nộp.', 409)
              check(used.length + 1 !== a.limit || b.confirmLast, 'Hãy xác nhận lượt cuối.', 409)
            }
          }
          return (
            await run(
              sql`insert into submissions(uid,pid,aid,request,kind,language,source,created,late,penalty,maximum,snapshot) values(${u.id},${p.id},${b.aid ?? null},${b.request},${kind},${b.language},${b.source},${created},${late},${late ? a!.penalty : 0},${item?.max ?? 100},${JSON.stringify(p)}) returning id`,
            )
          )[0]
        })
        res.code(202)
        return result
      },
    )
  }
  if (process.env.STATIC) {
    await app.register(files, { root: resolve('dist') })
    app.setNotFoundHandler((req, res) =>
      req.url.startsWith('/api/')
        ? res.code(404).send({ message: 'Không tìm thấy.' })
        : res.sendFile('index.html'),
    )
  }
  return app
}
