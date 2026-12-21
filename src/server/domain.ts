import { argumentsFor, type Signature } from '../shared/solution'
import { createHmac } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { isDeepStrictEqual as equal } from 'node:util'
import { twoSumStatement, type Query } from './db'
import {
  initialProblem,
  published,
  chosen,
  type Assignment,
  type Problem,
  type User,
  type Job,
} from '../shared/model'
export function check(ok: unknown, message = 'Bạn không có quyền truy cập.', statusCode = 403): asserts ok {
  if (!ok) throw Object.assign(new Error(message), { statusCode })
}
function standardProblem({ solution, ...p }: Problem & { solution?: Signature }): Problem {
  if (!solution) return p
  const blank = { ...p, cpp: '', py: '' }
  if (
    p.slug === 'two-sum' &&
    solution.method === 'twoSum' &&
    p.statement.startsWith('Cho mảng số nguyên `nums`')
  ) {
    return {
      ...blank,
      statement: twoSumStatement,
      tests: p.tests.map((t) => {
        const args = argumentsFor(solution, t.input)
        if (!args || !Array.isArray(args[0])) return t
        const [nums, target] = args
        if (!Array.isArray(JSON.parse(t.expected))) return t
        return {
          ...t,
          input: nums.length + ' ' + target + '\n' + nums.join(' '),
          expected: JSON.parse(t.expected)
            .sort((a: number, b: number) => a - b)
            .join(' '),
        }
      }),
    }
  }
  return {
    ...blank,
    statement:
      p.statement +
      '\n\nĐọc từng dòng theo thứ tự ' +
      solution.params.map((x) => x.name).join(', ') +
      '. In kết quả theo định dạng trong ví dụ.',
  }
}
export async function catalog(q: Query) {
  const problems = (await q<{ id: number; data: Problem }>(sql`select * from problems order by id`)).map(
    ({ data, id }) => {
      const p = standardProblem({ ...initialProblem, ...data, id })
      if (p.status !== 'DRAFT') {
        for (const t of p.tests) {
          if (t.input === '') t.emptyInput = true
          if (t.expected === '') t.emptyOutput = true
        }
      }
      return p
    },
  )
  const assignments = (
    await q<{ id: number; data: Assignment }>(sql`select * from assignments order by id desc`)
  ).map((r) => ({ ...r.data, id: r.id }))
  return { problems, assignments }
}
export async function saveProblem(q: Query, p: Problem) {
  const { problems, assignments } = await catalog(q)
  const old = problems.find((x) => x.id === p.id)
  check(!p.id || old)
  if (old)
    check(
      !assignments.some(
        (a) =>
          a.status !== 'ARCHIVED' &&
          a.items.some((i) => i.pid === p.id && i.language && !p.languages.includes(i.language)),
      ),
      'Ngôn ngữ này đang được chỉ định trong bài thực hành.',
      400,
    )
  for (const t of p.tests) {
    if (t.input !== '') delete t.emptyInput
    if (t.expected !== '') delete t.emptyOutput
  }
  if (p.status !== 'DRAFT') {
    check(
      p.statement.trim() &&
        p.tests.some((t) => t.sample) &&
        p.tests.some((t) => !t.sample) &&
        p.tests.some((t) => t.weight),
      'Cần nội dung đề, test mẫu, test ẩn và tổng trọng số dương.',
      400,
    )
    for (const [i, t] of p.tests.entries()) {
      check(t.input || t.emptyInput, `Nhập Input test ${i + 1} hoặc xác nhận Input rỗng.`, 400)
      check(t.expected || t.emptyOutput, `Nhập Output test ${i + 1} hoặc xác nhận Output rỗng.`, 400)
    }
  }
  if (old) {
    check(p.status !== 'DRAFT' || old.status === 'DRAFT', 'Không thể chuyển đề đã xuất bản về nháp.', 400)
    check(old.status !== 'ARCHIVED' || p.status === 'PRIVATE', 'Khôi phục đề về riêng tư trước.', 400)
    if (p.status === 'ARCHIVED')
      check(
        !assignments.some(
          (a) =>
            a.status === 'ASSIGNED' && Date.now() < (a.end || a.due) && a.items.some((i) => i.pid === p.id),
        ),
        'Đề thuộc bài thực hành chưa kết thúc.',
        400,
      )
    if (
      (
        await q(
          sql`select id from submissions where pid=${p.id} and aid is not null and kind='SUBMIT' limit 1`,
        )
      ).length
    ) {
      for (const k of ['tests', 'time', 'memory', 'languages', 'exact'] as const)
        check(equal(p[k], old[k]), 'Đề đã có bài tính điểm. Hãy nhân bản để đổi cấu hình chấm.', 400)
    }
    return (
      await q(sql`update problems set slug=${p.slug},data=${JSON.stringify(p)} where id=${p.id} returning id`)
    )[0]
  }
  check(p.status !== 'ARCHIVED')
  return (
    await q(sql`insert into problems(slug,data) values(${p.slug},${JSON.stringify(p)}) returning id`)
  )[0]
}
export async function saveAssignment(q: Query, a: Assignment) {
  const { problems, assignments } = await catalog(q)
  const old = assignments.find((x) => x.id === a.id)
  check(!a.id || old)
  if (old && old.status !== 'DRAFT') {
    check(
      old.status === 'ASSIGNED' && equal({ ...old, due: a.due, end: a.end, status: a.status }, a),
      'Bài đã giao chỉ có thể gia hạn hoặc lưu trữ.',
      400,
    )
    if (a.status === 'ARCHIVED')
      check(Date.now() >= (old.end || old.due) && a.due === old.due && a.end === old.end)
    else
      check(
        a.status === 'ASSIGNED' &&
          a.due >= old.due &&
          a.end >= old.end &&
          !!a.end === !!old.end &&
          !(old.delay && published(old)),
        'Chỉ được gia hạn trước khi công bố điểm trì hoãn.',
        400,
      )
  } else check(a.status !== 'ARCHIVED')
  if (a.status !== 'DRAFT')
    check(
      a.items.length && a.open && a.due > a.open && (!a.end || a.end > a.due),
      'Chọn đề và kiểm tra thời gian mở, hạn nộp, hạn muộn.',
      400,
    )
  check(
    a.items.every(
      ({ pid, language }) => !language || problems.find((p) => p.id === pid)?.languages.includes(language),
    ),
    'Ngôn ngữ chỉ định không được đề cho phép.',
    400,
  )
  check(
    new Set(a.items.map((i) => i.pid)).size === a.items.length &&
      a.items.every((i) =>
        problems.some(
          (p) => p.id === i.pid && (['PUBLIC', 'PRIVATE'].includes(p.status) || a.status === 'ARCHIVED'),
        ),
      ),
    'Đề trùng hoặc chưa xuất bản.',
    400,
  )
  return (
    await q(
      a.id
        ? sql`update assignments set data=${JSON.stringify(a)} where id=${a.id} returning id`
        : sql`insert into assignments(data) values(${JSON.stringify(a)}) returning id`,
    )
  )[0]
}
export const teacher = (u: User) => u.role === 'instructor'
export const canSee = (a: Assignment) =>
  a.status === 'ASSIGNED' && Date.now() >= a.open && (a.review || Date.now() < (a.end || a.due))
export function visible(j: Job, a: Assignment | undefined, admin: boolean, detail = false) {
  const { id, pid, aid, language, created, late, title, kind } = j
  const receipt = {
    id,
    pid,
    aid,
    language,
    created: Number(created),
    late,
    title,
    kind,
    ...(admin ? { uid: j.uid, name: j.name } : {}),
    ...(detail ? { source: j.source } : {}),
  }
  if (!admin && a && kind === 'SUBMIT' && !published(a)) return { ...receipt, status: 'HELD' }
  const { status, verdict, score, penalty, maximum, progress } = j
  return {
    ...receipt,
    status,
    verdict,
    score,
    penalty,
    maximum,
    progress,
    ...(detail
      ? {
          output: j.output,
          results: j.results.map((r) =>
            r.hidden ? { index: r.index, hidden: true, verdict: r.verdict } : r,
          ),
          total: j.snapshot.tests.length,
          custom: j.kind === 'RUN' && !!j.snapshot.tests[0] && 'custom' in j.snapshot.tests[0],
          time: j.snapshot.time,
        }
      : {}),
  }
}
export const columns = sql.raw('id,code,name,email,role,status,reason,temporary')
export async function data(q: Query, u: User) {
  const admin = teacher(u)
  const { problems, assignments } = await catalog(q)
  const users = await q<User>(sql`select ${columns} from users where role='student' order by id`)
  const all = await q<Job>(
    sql`select s.id,uid,pid,aid,kind,language,created,late,penalty,maximum,s.status,verdict,score,progress,u.name,p.data->>'title' title from submissions s join users u on u.id=uid join problems p on p.id=pid where kind='SUBMIT' order by s.id desc`,
  )
  const jobs = all
    .filter((j) => admin || j.uid === u.id)
    .map((j) =>
      visible(
        j,
        assignments.find((a) => a.id === j.aid),
        admin,
      ),
    )
  const practice = all.filter(
    (j) =>
      !j.aid &&
      users.some((v) => v.id === j.uid) &&
      problems.some((p) => p.id === j.pid && p.status === 'PUBLIC'),
  )
  const aliases = await q<{ id: number; salt: string }>(
    sql`select id,alias_seed::text as salt from users where role='student'`,
  )
  const ranks: Record<string, unknown> = {}
  for (const a of [undefined, ...assignments]) {
    if (
      a &&
      (!a.rank || a.status === 'DRAFT' || !published(a) || Date.now() < (a.live ? a.open : a.end || a.due))
    )
      continue
    const rows = users
      .filter((v) => v.status === 'ACTIVE')
      .map((v) => {
        const solved = problems.filter((p) =>
          practice.some((j) => j.uid === v.id && j.pid === p.id && j.verdict === 'AC'),
        )
        const scores = a?.items.map(
          (i) =>
            chosen(
              all.filter((j) => j.uid === v.id && j.aid === a.id && j.pid === i.pid),
              a.last,
            )?.score ?? 0,
        )
        const values =
          a && scores
            ? [scores.reduce((s, x) => s + x, 0), scores.filter((x, k) => x === a.items[k].max).length, 0]
            : [
                solved.length,
                ...['Khó', 'Trung bình'].map((d) => solved.filter((p) => p.difficulty === d).length),
              ]
        const name = a?.anonymous
          ? 'Ẩn danh ' +
            createHmac('sha256', aliases.find((x) => x.id === v.id)!.salt)
              .update(String(a.id))
              .digest('hex')
              .slice(0, 8)
          : v.name
        return { name, self: v.id === u.id, values, rank: 0 }
      })
      .sort((x, y) => y.values[0] - x.values[0] || y.values[1] - x.values[1] || y.values[2] - x.values[2])
    rows.forEach((r, i) => {
      r.rank = i && equal(r.values, rows[i - 1].values) ? rows[i - 1].rank : i + 1
    })
    ranks[a?.id || 0] = rows
  }
  return {
    offline: !process.env.DATABASE_URL,
    jobs,
    ranks,
    users: admin ? users : [],
    now: Date.now(),
    assignments: assignments
      .filter((a) => admin || a.status !== 'DRAFT')
      .map((a) => (admin || a.open <= Date.now() ? a : { ...a, items: [] })),
    problems: problems
      .filter(
        (p) =>
          admin ||
          p.status === 'PUBLIC' ||
          (p.status === 'PRIVATE' &&
            assignments.some((a) => canSee(a) && a.items.some((i) => i.pid === p.id))),
      )
      .map((p) => {
        const list = practice.filter((j) => j.pid === p.id && j.score != null)
        const mine = list.filter((j) => j.uid === u.id)
        return {
          ...p,
          tests: admin ? p.tests : p.tests.filter((t) => t.sample),
          rate:
            list.length >= 5
              ? Math.round((list.filter((j) => j.verdict === 'AC').length / list.length) * 100)
              : undefined,
          solved: mine.some((j) => j.verdict === 'AC') ? 'Đã giải' : mine.length ? 'Đã thử' : 'Chưa thử',
        }
      }),
  }
}
