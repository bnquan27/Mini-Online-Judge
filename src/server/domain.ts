import { argumentsFor, type Signature } from '../shared/solution'
import { publicationIssues } from '../shared/publication'
import { createHmac } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { isDeepStrictEqual as equal } from 'node:util'
import { twoSumStatement, type Query } from './db'
import {
  initialProblem,
  closesAt,
  published,
  chosen,
  type Assignment,
  type Problem,
  type User,
  type Job,
} from '../shared/model'
import { check, requireInstructor, requireOpenClass, requireClassAccess } from './access'
import type { ClassData, ClassGradeRow } from '../shared/classes'
import { pendingCounts } from './classes'
import { assignmentNotice } from './notices'
export { check } from './access'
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
  const problems = (
    await q<{
      id: number
      data: Problem
      owner_id: number
      author: string
      rooms: number[]
    }>(sql`
      select p.id,p.data,p.owner_id,u.name author,
        array(select pc.class_id from problem_classes pc join classes c on c.id=pc.class_id
          where pc.problem_id=p.id and c.owner_id=p.owner_id order by pc.class_id) rooms
      from problems p join users u on u.id=p.owner_id order by p.id`)
  ).map(({ data, id, owner_id, author, rooms }) => {
    const p = standardProblem({ ...initialProblem, ...data, id })
    if (p.status !== 'DRAFT') {
      for (const t of p.tests) {
        if (t.input === '') t.emptyInput = true
        if (t.expected === '') t.emptyOutput = true
      }
    }
    return { ...p, ownerId: owner_id, authorName: author, classIds: rooms }
  })
  const assignments = (
    await q<{ id: number; data: Assignment; class_id: number }>(
      sql`select * from assignments order by id desc`,
    )
  ).map((r) => ({ ...r.data, id: r.id, classId: r.class_id }))
  return { problems, assignments }
}
export async function saveProblem(q: Query, user: User, p: Problem) {
  requireInstructor(user)
  const { problems, assignments } = await catalog(q)
  const old = problems.find((x) => x.id === p.id)
  check(!p.id || old?.ownerId === user.id)
  const { classIds = [], ...content } = p
  const [issue] = publicationIssues(p)
  if (issue) check(false, issue.message, 400)
  if (classIds.length) {
    const owned = await q(sql`select id from classes where owner_id=${user.id} and status='ACTIVE'
      and id in (${sql.join(
        classIds.map((id) => sql`${id}`),
        sql`,`,
      )}) order by id for share`)
    check(owned.length === classIds.length, 'Chỉ được chọn lớp đang hoạt động do bạn quản lý.')
  }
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
    delete content.publishPublic
  }
  if (old) {
    check(p.status !== 'DRAFT' || old.status === 'DRAFT', 'Không thể chuyển đề đã xuất bản về nháp.', 400)
    check(old.status !== 'ARCHIVED' || p.status === 'PRIVATE', 'Khôi phục đề về riêng tư trước.', 400)
    if (p.status === 'ARCHIVED')
      check(
        !assignments.some(
          (a) =>
            a.status === 'ASSIGNED' && Date.now() < closesAt(a) && a.items.some((i) => i.pid === p.id),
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
  } else {
    check(p.status !== 'ARCHIVED')
  }
  const [saved] = await q<{ id: number }>(
    old
      ? sql`update problems set slug=${p.slug},data=${JSON.stringify(content)} where id=${p.id} returning id`
      : sql`insert into problems(slug,data,owner_id) values(${p.slug},${JSON.stringify(content)},${user.id}) returning id`,
  )
  if (old) await q(sql`delete from problem_classes where problem_id=${saved.id}`)
  if (classIds.length)
    await q(sql`insert into problem_classes(problem_id,class_id) values
    ${sql.join(
      classIds.map((id) => sql`(${saved.id},${id})`),
      sql`,`,
    )}`)
  return saved
}
export async function deleteDraft(q: Query, user: User, resource: 'problems' | 'assignments', id: number) {
  requireInstructor(user)
  const missing = 'Không tìm thấy bản nháp.'
  const published = 'Chỉ được xóa bản nháp.'
  const linked = 'Bản nháp đang được sử dụng.'
  if (resource === 'problems') {
    const [p] = await q<{ owner_id: number; status: string }>(
      sql`select owner_id, data->>'status' as status from problems where id=${id} for update`,
    )
    check(p, missing, 404)
    check(p.owner_id === user.id)
    check(p.status === 'DRAFT', published, 409)
    const refs =
      await q(sql`select 1 from assignments where data->'items' @> ${JSON.stringify([{ pid: id }])}::jsonb
      union all select 1 from submissions where pid=${id} limit 1`)
    check(!refs.length, linked, 409)
    await q(sql`delete from problems where id=${id}`)
  } else {
    const [a] = await q<{ class_id: number; status: string }>(
      sql`select class_id, data->>'status' as status from assignments where id=${id} for update`,
    )
    check(a, missing, 404)
    const room = await requireOpenClass(q, user, a.class_id)
    check(room.ownerId === user.id)
    check(a.status === 'DRAFT', published, 409)
    check(!(await q(sql`select 1 from submissions where aid=${id} limit 1`)).length, linked, 409)
    await q(sql`delete from assignments where id=${id}`)
  }
  return { ok: true }
}
export async function saveAssignment(q: Query, user: User, a: Assignment) {
  requireInstructor(user)
  await requireOpenClass(q, user, a.classId)
  const { problems, assignments } = await catalog(q)
  const old = assignments.find((x) => x.id === a.id)
  check(!a.id || old?.classId === a.classId)
  check(a.items.every((i) => problems.some((p) => p.id === i.pid && p.ownerId === user.id)))
  const now = Date.now()
  if (old && old.status !== 'DRAFT') {
    const { closedAt, publishAt, closeReason, ...original } = old
    check(
      old.status === 'ASSIGNED' && equal({ ...original, due: a.due, end: a.end, status: a.status }, a),
      'Bài đã giao chỉ có thể gia hạn hoặc lưu trữ.',
      400,
    )
    if (a.status === 'ARCHIVED') {
      check(now >= closesAt(old) && a.due === old.due && a.end === old.end)
      a = { ...old, status: 'ARCHIVED' }
    } else {
      check(!closedAt, 'Bài đã đóng sớm. Hãy dùng Mở lại.', 409)
      check((a.due === old.due || a.due > now) && (a.end === old.end || a.end > now) &&
        (a.due > old.due || a.end > old.end), 'Hạn mới phải ở tương lai và sau hạn cũ.', 400)
      check(
        a.status === 'ASSIGNED' &&
          a.due >= old.due &&
          a.end >= old.end &&
          !!a.end === !!old.end &&
          !(old.delay && published(old, now)),
        'Chỉ được gia hạn trước khi công bố điểm trì hoãn.',
        400,
      )
    }
  } else {
    check(a.status !== 'ARCHIVED')
    check(!a.due || a.due > now, 'Hạn nộp phải ở tương lai.', 400)
    check(!a.open || a.open > now, 'Giờ mở phải ở tương lai.', 400)
    check(
      (!a.due || a.due > a.open) && (!a.end || (a.due && a.end > a.due)),
      'Kiểm tra thứ tự giờ mở, hạn nộp và hạn muộn.',
      400,
    )
  }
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
  const [saved] = await q<{ id: number }>(
      a.id
        ? sql`update assignments set data=${JSON.stringify(a)} where id=${a.id} returning id`
        : sql`insert into assignments(class_id,data) values(${a.classId},${JSON.stringify(a)}) returning id`,
    )
  if (a.status === 'ASSIGNED') await assignmentNotice(q, { ...a, id: saved.id }, old?.status === 'ASSIGNED' ? 'extend' : 'assign')
  return saved
}
export const teacher = (u: User) => u.role === 'instructor'
export async function requirePractice(q: Query, u: User, pid: number) {
  if (teacher(u)) {
    check(
      (
        await q(
          sql`select id from problems where id=${pid} and owner_id=${u.id} and data->>'status'<>'ARCHIVED'`,
        )
      ).length,
    )
    return
  }
  check(
    (
      await q(sql`select m.student_id from problems p join problem_classes pc on pc.problem_id=p.id
    join classes c on c.id=pc.class_id and c.owner_id=p.owner_id
    join class_members m on m.class_id=c.id
    where p.id=${pid} and p.data->>'status'='PUBLIC' and c.status='ACTIVE'
      and m.student_id=${u.id} and m.status='ACTIVE' limit 1 for share of c,m`)
    ).length,
  )
}
export const canSee = (a: Assignment) =>
  a.status === 'ASSIGNED' && Date.now() >= a.open && (a.review || Date.now() < closesAt(a))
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
  if (!admin && a && kind === 'SUBMIT' && !published(a)) {
    return { ...receipt, status: 'HELD' } satisfies typeof receipt & { status: 'HELD' }
  }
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
export const columns = sql.raw('id,code,name,email,role,status,temporary')
export async function getClassData(q: Query, u: User, classId: number) {
  const room = await requireClassAccess(q, u, classId)
  const [summary] = await q<{
    instructorName: string
    memberCount: number
    requestedCount?: number
    invitedCount?: number
  }>(sql`select u.name as "instructorName",
    (select count(*)::int from class_members m join users s on s.id=m.student_id where m.class_id=${classId} and m.status='ACTIVE' and s.status='ACTIVE') as "memberCount"
    ${pendingCounts(u)} from users u join classes c on c.owner_id=u.id where c.id=${classId}`)
  const classroom = { ...room, ...summary }
  const scoped = await data(q, u, classId)
  const ids = new Set(scoped.assignments.flatMap((a) => a.items.map((i) => i.pid)))
  return { ...scoped, classroom, problems: scoped.problems.filter((p) => ids.has(p.id)) }
}
export function gradeRows(result: Awaited<ReturnType<typeof getClassData>>, u: User): ClassGradeRow[] {
  const students = teacher(u) ? result.users : [u]
  return result.assignments
    .filter((a) => a.status !== 'DRAFT' && (teacher(u) || published(a)))
    .flatMap((a) =>
      students.map((student) => {
        const items = a.items.map(({ pid }): ClassGradeRow['items'][number] => {
          const attempts = result.jobs
            .filter((j) => 'score' in j)
            .filter((j) => j.aid === a.id && j.pid === pid && (!teacher(u) || j.uid === student.id))
          const latest = attempts.at(0)
          const job = chosen(attempts, a.last)
          const latestStatus = !latest
            ? 'NONE'
            : latest.status === 'PENDING' || latest.status === 'RUNNING'
              ? latest.status
              : latest.verdict === 'SYSTEM_ERROR'
                ? 'SYSTEM_ERROR'
                : 'GRADED'
          return { pid, submissionId: job?.id ?? null, score: job?.score ?? 0, latestStatus }
        })
        return {
          studentId: student.id,
          assignmentId: a.id,
          code: student.code ?? '',
          name: student.name,
          items,
          total: items.reduce((sum, i) => sum + i.score, 0),
        }
      }),
    )
}
export async function data(q: Query, u: User, classId?: number) {
  const admin = teacher(u)
  const [counts] = await q<{ invitationCount: number; requestCount: number; unreadCount: number }>(sql`select
    (select count(*)::int from notifications where uid=${u.id} and not seen and visible_at<=${Date.now()}) as "unreadCount",
    count(*) filter(where m.status='INVITED' and m.student_id=${u.id})::int as "invitationCount",
    count(*) filter(where m.status='REQUESTED' and (m.student_id=${u.id} or c.owner_id=${u.id}))::int as "requestCount"
    from class_members m join classes c on c.id=m.class_id where c.status='ACTIVE'`)
  const classes = await q<{ id: number; name: string; code: string; status: string }>(
    sql`select id,name,code,status from classes c where (owner_id=${u.id} or exists(select 1 from class_members m where m.class_id=c.id and student_id=${u.id} and m.status='ACTIVE')) ${classId ? sql`and id=${classId}` : sql``} order by id`,
  )
  const catalogData = await catalog(q)
  const problems = catalogData.problems
  const activeRooms = new Set(classes.filter((c) => c.status === 'ACTIVE').map((c) => c.id))
  const practiceRooms = new Map(problems.map((p) => [p.id, p.classIds.filter((id) => activeRooms.has(id))]))
  const bank = new Set(
    problems
      .filter((p) => (admin ? p.ownerId === u.id : p.status === 'PUBLIC' && practiceRooms.get(p.id)?.length))
      .map((p) => p.id),
  )
  const assignments = catalogData.assignments.filter(
    (a) => classes.some((c) => c.id === a.classId) && (admin || a.status !== 'DRAFT'),
  )
  const roster = await q<{ class_id: number; student_id: number }>(
    sql`select class_id,student_id from class_members where status='ACTIVE' and class_id in (select id from classes c where owner_id=${u.id} or exists(select 1 from class_members m where m.class_id=c.id and m.student_id=${u.id} and m.status='ACTIVE'))`,
  )
  const users = await q<User>(sql`select ${columns} from users where role='student' order by id`)
  const all = await q<Job>(
    sql`select s.id,uid,pid,aid,kind,language,created,late,penalty,maximum,s.status,verdict,score,progress,u.name,p.data->>'title' title from submissions s join users u on u.id=uid join problems p on p.id=pid where kind='SUBMIT' order by s.id desc`,
  )
  const byId = new Map(assignments.map((a) => [a.id, a]))
  const attemptsUsed: ClassData['attemptsUsed'] = {}
  const jobs: ReturnType<typeof visible>[] = []
  for (const j of all) {
    if (j.aid === null) {
      if (!classId && j.uid === u.id && bank.has(j.pid)) jobs.push(visible(j, undefined, admin))
      continue
    }
    const assignment = byId.get(j.aid)
    if (!assignment || (!admin && j.uid !== u.id)) continue
    if (j.verdict !== 'SYSTEM_ERROR') {
      const counts = (attemptsUsed[j.aid] ??= {})
      counts[j.pid] = (counts[j.pid] ?? 0) + 1
    }
    jobs.push(visible(j, assignment, admin))
  }
  const practice = all.filter(
    (j) =>
      !j.aid &&
      users.some((v) => v.id === j.uid) &&
      problems.some((p) => p.id === j.pid && p.status === 'PUBLIC') &&
      roster.some((m) => m.student_id === j.uid && practiceRooms.get(j.pid)?.includes(m.class_id)),
  )
  const aliases = await q<{ id: number; salt: string }>(
    sql`select id,alias_seed::text as salt from users where role='student'`,
  )
  const ranks: Record<string, unknown> = {}
  for (const a of [undefined, ...assignments]) {
    if (!a && classId) continue
    if (
      a &&
      (!a.rank || a.status === 'DRAFT' || !published(a) || Date.now() < (a.live ? a.open : closesAt(a)))
    )
      continue
    const rows = users
      .filter(
        (v) =>
          v.status === 'ACTIVE' &&
          (a
            ? roster.some((m) => m.class_id === a.classId && m.student_id === v.id)
            : practice.some((j) => j.uid === v.id)),
      )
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
    ...counts,
    attemptsUsed,
    jobs,
    ranks,
    classes,
    users:
      admin && classId
        ? users.filter(
            (v) =>
              v.status === 'ACTIVE' && roster.some((m) => m.class_id === classId && m.student_id === v.id),
          )
        : [],
    now: Date.now(),
    assignments: assignments
      .filter((a) => admin || a.status !== 'DRAFT')
      .map((a) => (admin || a.open <= Date.now() ? a : { ...a, items: [] })),
    problems: problems
      .filter(
        (p) =>
          bank.has(p.id) ||
          (!admin &&
            (p.status === 'PUBLIC' || p.status === 'PRIVATE') &&
            assignments.some(
              (a) => activeRooms.has(a.classId) && canSee(a) && a.items.some((i) => i.pid === p.id),
            )),
      )
      .map((p) => {
        const list = practice.filter((j) => j.pid === p.id && j.score != null)
        const mine = list.filter((j) => j.uid === u.id)
        return {
          ...p,
          classIds: admin ? p.classIds : p.status === 'PUBLIC' ? practiceRooms.get(p.id) : [],
          practiceAllowed: bank.has(p.id) && p.status !== 'ARCHIVED',
          tests: admin && p.ownerId === u.id ? p.tests : p.tests.filter((t) => t.sample),
          rate:
            list.length >= 5
              ? Math.round((list.filter((j) => j.verdict === 'AC').length / list.length) * 100)
              : undefined,
          solved: mine.some((j) => j.verdict === 'AC') ? 'Đã giải' : mine.length ? 'Đã thử' : 'Chưa thử',
        }
      }),
  }
}
