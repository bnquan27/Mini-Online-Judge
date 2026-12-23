import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import ExcelJS from 'exceljs'
import { readCases, type Test } from '../src/client/test-cases'
import { initialProblem, initialAssignment, type Assignment, type User, type Job } from '../src/shared/model'

let teacher: APIRequestContext
const origin = process.env.ORIGIN || 'http://localhost:3010'
const correct = 'print(sum(map(int,input().split())))'
const partial = 'print(5)'
const cpp = '#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}'
async function post(client: APIRequestContext, path: string, data: object) {
  const send = () => client.post('/api/' + path, { data, headers: { origin } })
  let response = await send()
  if (response.status() === 429 && path.startsWith('auth/')) {
    await new Promise((resolve) =>
      setTimeout(resolve, 1000 * (Number(response.headers()['retry-after'] || 60) + 1)),
    )
    response = await send()
  }
  await expect(response).toBeOK()
  return response.json()
}
test.beforeAll(async ({ playwright }) => {
  teacher = await playwright.request.newContext({ baseURL: origin })
  await post(teacher, 'auth/login', {
    email: 'teacher@demo.vn',
    password: process.env.DEMO_PASSWORD || 'MiniJudge@123',
  })
  expect((await (await teacher.get('/api/data')).json()).offline).toBe(false)
})
test.afterAll(async () => teacher.dispose())
async function fixture(page: Page, settings: Partial<Assignment> = {}) {
  const token = randomUUID().slice(0, 8)
  const student = page.request,
    code = '00' + token
  await post(student, 'auth/register', {
    role: 'student',
    name: 'Người học ' + token,
    email: token + '@example.org',
    code,
    password: 'Exercise123!',
  })
  const user: User = await (await student.get('/api/me')).json()
  const { id: classId } = await post(teacher, 'classes', { name: 'Lớp ' + token, visibility: 'DISCOVERABLE' })
  await post(student, `classes/${classId}/join`, {})
  await post(teacher, `classes/${classId}/members/${user.id}/approve`, {})
  const { id: pid } = await post(teacher, 'problems', {
    ...initialProblem,
    title: 'Phép cộng ' + token,
    slug: 'plus-' + token,
    status: 'PRIVATE',
    statement: 'In tổng hai số nguyên.',
    time: 500,
    tests: [
      { input: '2 3', expected: '5', sample: true, weight: 12 },
      { input: '11111 22222', expected: '33333', sample: false, weight: 8 },
    ],
  })
  const now = Date.now()
  const a = {
    ...initialAssignment,
    classId,
    title: 'Thực hành ' + token,
    status: 'ASSIGNED',
    open: now + 1200,
    due: now + 120000,
    items: [{ pid, max: 5 }],
    ...settings,
  }
  const startLate = a.due <= now
  if (startLate) a.due = now + 3000
  const { id: aid } = await post(teacher, 'assignments', a)
  await expect.poll(async () => (await (await teacher.get('/api/data')).json()).now).toBeGreaterThanOrEqual(startLate ? a.due : a.open)
  const path = 'problems/' + pid + '/submissions'
  const submit = (source: string, extra: object = {}) =>
    post(student, path, { source, aid, language: 'py', request: randomUUID(), ...extra })
  return {
    aid,
    pid,
    user,
    code,
    student,
    submit,
    path,
    workspace: '/assignments/' + aid + '/problems/' + pid,
    a,
  }
}
async function result(client: APIRequestContext, id: number) {
  const get = async () => (await client.get('/api/submissions/' + id)).json()
  await expect
    .poll(async () => (await get()).status, { timeout: 45000, intervals: [300, 500, 1000] })
    .toBe('DONE')
  return get()
}
test('F23–F29 · ZIP và Excel tải về giữ điểm, loại test và bảo vệ đáp án ẩn', async ({ page }) => {
  const { student, pid, submit } = await fixture(page)
  const tests: Test[] = []
  for (const ext of ['zip', 'xlsx']) {
    const name = 'mau-test-case.' + ext
    const response = await teacher.get('/templates/' + name)
    await expect(response).toBeOK()
    const parsed = await readCases([new File([new Uint8Array(await response.body())], name)])
    expect(parsed.errors).toEqual([])
    const imported = parsed.rows.map(row => row.test)
    expect(imported).toHaveLength(5)
    if (ext === 'zip') tests.push(...imported)
    else expect(imported).toEqual(tests)
  }
  const data = async (client: APIRequestContext) => {
    const response = await client.get('/api/data')
    await expect(response).toBeOK()
    return (await response.json()).problems.find((p: { id: number }) => p.id === pid)
  }
  await post(teacher, 'problems', { ...await data(teacher), tests })
  expect((await data(teacher)).tests).toEqual(tests)
  expect((await data(student)).tests).toHaveLength(2)
  for (const [source, verdict, score] of [
    [correct, 'AC', 5],
    ['a,b=map(int,input().split())\nprint(a+b if b==3 else 999)', 'WA', 2],
    ['print(999)', 'WA', 0],
  ] as const) {
    const job = await result(student, (await submit(source)).id)
    expect(job).toMatchObject({ verdict, score, total: 5 })
    expect(job.results[4]).toEqual({ index: 5, hidden: true, verdict })
    expect(JSON.stringify(job)).not.toContain('-100 -200')
  }
})

test('F21 · giao riêng không mở luyện tập, duyệt lớp cấp quyền và rời lớp thu hồi quyền', async ({ page }) => {
  const { student, user, pid, path, a, submit } = await fixture(page)
  const read = async () => {
    const response = await student.get('/api/data')
    await expect(response).toBeOK()
    return response.json().then(({ problems }) => problems.find((p: { id: number }) => p.id === pid))
  }
  const practice = () => student.post('/api/' + path, {
    headers: { origin }, data: { language: 'py', source: correct, request: randomUUID() },
  })
  expect(await read()).toMatchObject({ practiceAllowed: false, status: 'PRIVATE' })
  expect((await practice()).status()).toBe(403)
  expect((await result(student, (await submit(correct)).id)).verdict).toBe('AC')
  const bank = await (await teacher.get('/api/data')).json()
  const problem = bank.problems.find((p: { id: number }) => p.id === pid)
  const makeClass = () => post(teacher, 'classes', { name: 'F21 ' + randomUUID().slice(0,8), visibility: 'DISCOVERABLE' })
  const room = await makeClass()
  const hidden = await makeClass()
  await post(teacher, 'problems', { ...problem, status: 'PUBLIC', classIds: [room.id, hidden.id] })
  const root = `classes/${room.id}`
  await post(student, root + '/join', {})
  expect((await (await teacher.get('/api/' + root)).json()).classroom).toMatchObject({ requestedCount: 1, memberCount: 0 })
  expect(await read()).toMatchObject({ classIds: [], practiceAllowed: false })
  expect((await practice()).status()).toBe(403)
  await post(teacher, root + `/members/${user.id}/approve`, {})
  expect(await read()).toMatchObject({ classIds: [room.id], practiceAllowed: true })
  const job = await practice()
  expect(job.status()).toBe(202)
  const { id } = await job.json()
  expect((await result(student, id)).verdict).toBe('AC')
  await post(student, root + '/leave', {})
  expect((await practice()).status()).toBe(403)
  expect((await student.get('/api/submissions/' + id)).status()).toBe(403)
  expect(await read()).toMatchObject({ classIds: [], practiceAllowed: false })
  await post(student, `classes/${a.classId}/leave`, {})
  expect(await read()).toBeUndefined()
})

async function writeCode(page: Page, code: string) {
  const language = page.getByRole('combobox', { name: 'Ngôn ngữ', exact: true })
  await language.selectOption('py')
  await expect(language).toHaveValue('py')
  await page.locator('.monaco-editor').first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(code)
}
for (const [language, source, want] of [
  ['cpp', cpp, 'AC'],
  ['cpp', 'int main( {', 'CE'],
  ['cpp', 'int main(){for(;;){}}', 'TLE'],
  ['py', 'raise SystemExit(3)', 'RE'],
  ['py', 'print("a"*1200000)', 'RE'],
  ['py', partial, 'WA'],
]) {
  test('JUDGE-01 · ' + language + ' ' + want + ' · ' + source.slice(0, 20), async ({ page }) => {
    const { submit, student } = await fixture(page)
    const { id } = await submit(source, { language })
    const job = await result(student, id)
    expect(job.verdict).toBe(want)
    if (source.includes('1200000')) expect(job.results[0].error).toContain('Output limit exceeded')
    if (want === 'CE') expect(job.output).toContain('error')
    if (want !== 'AC') expect((await result(student, (await submit(correct)).id)).verdict).toBe('AC')
  })
}
test('RUN-01 · Chạy mẫu và tùy chỉnh không trừ lượt, không lưu lịch sử', async ({ page }) => {
  const { workspace, student } = await fixture(page, { limit: 1 })
  await page.goto(workspace)
  await writeCode(page, correct)
  await page.keyboard.press("Control+'")
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible({ timeout: 20000 })
  await page.getByRole('button', { name: 'Test case' }).click()
  await page.getByText('+ Tùy chỉnh').click()
  await page.getByLabel('Input', { exact: true }).fill('15 26')
  await page.getByRole('button', { name: 'Chạy thử' }).click()
  await expect(page.getByText('41', { exact: true })).toBeVisible({ timeout: 20000 })
  expect((await (await student.get('/api/data')).json()).jobs).toEqual([])
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeEnabled()
})
test('SUBMISSION-01 · Xác nhận lượt cuối, chống gửi trùng và hai yêu cầu đồng thời', async ({ page }) => {
  const { student, aid, path, workspace } = await fixture(page, { limit: 1 })
  await page.goto(workspace)
  await writeCode(page, correct)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('dialog')).toContainText('lượt cuối')
  await page.keyboard.press('Escape')
  const data = { source: correct, language: 'py', confirmLast: true, aid }
  const requests = [randomUUID(), randomUUID()]
  const send = (request: string) =>
    student.post('/api/' + path, { data: { ...data, request }, headers: { origin } })
  const responses = await Promise.all(requests.map(send))
  expect(responses.map((r) => r.status()).sort()).toEqual([202, 409])
  const winner = responses.findIndex((r) => r.ok())
  const receipt = await responses[winner].json()
  expect(await (await send(requests[winner])).json()).toEqual(receipt)
  await page.reload()
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeDisabled()
})
test('CLASS-REJOIN · giữ điểm và lượt sau khi rời hoặc bị xóa rồi vào lại', async ({ page }) => {
  const { a, student, submit, path, aid, user, code } = await fixture(page, { limit: 1 })
  const root = `classes/${a.classId}`
  const member = `${root}/members/${user.id}`
  const { id } = await submit(correct, { confirmLast: true })
  const detail = `/api/submissions/${id}`
  expect((await result(student, id)).score).toBe(5)
  for (const action of ['leave', 'remove']) {
    if (action === 'leave') await post(student, `${root}/leave`, {})
    else await post(teacher, `${member}/remove`, { reason: 'Đổi lớp' })
    expect((await student.get(detail)).status()).toBe(403)
    if (action === 'leave') {
      await post(student, `${root}/join`, {})
      await post(teacher, `${member}/approve`, {})
    } else {
      await post(teacher, `${root}/invite`, { code })
      await post(student, `invitations/${a.classId}/accept`, {})
    }
    expect(await (await student.get(detail)).json()).toMatchObject({ id, aid, score: 5 })
    const retry = await student.post('/api/' + path, {
      data: { source: correct, language: 'py', aid, request: randomUUID(), confirmLast: true },
      headers: { origin },
    })
    expect(retry.status()).toBe(409)
    expect(await retry.json()).toMatchObject({ message: 'Bạn đã hết lượt nộp.' })
  }
})

test('SUBMISSION-03 · So sánh với điểm cao nhất trước từng lần nộp', async ({ page }) => {
  const { submit, student } = await fixture(page, { last: true })
  const first = await submit(partial)
  await result(student, first.id)
  const second = await submit(correct)
  await result(student, second.id)
  const third = await submit(correct)
  await result(student, third.id)
  await page.goto('/submissions/' + first.id)
  await expect(page.getByText(/1 \/ 2 test đạt/)).toBeVisible()
  await expect(page.getByText(/điểm tốt nhất trước đó/)).toHaveCount(0)
  await page.goto('/submissions/' + second.id)
  await expect(page.getByText('+2 điểm so với điểm tốt nhất trước đó')).toBeVisible()
  await page.goto('/submissions/' + third.id)
  await expect(page.getByText('Bằng điểm tốt nhất trước đó')).toBeVisible()
})

test('SUBMISSION-02 · Chấm một phần, bảo vệ test ẩn và khôi phục mã', async ({ page }) => {
  const { submit, student, workspace } = await fixture(page)
  const { id } = await submit(partial)
  const job = await result(student, id)
  expect(job.score).toBe(3)
  expect(job.results[1]).toEqual({ index: 2, hidden: true, verdict: 'WA' })
  expect(JSON.stringify(job)).not.toContain('11111')
  await page.goto('/submissions/' + id)
  await expect(page.getByText(/1 \/ 2 test đạt/)).toBeVisible()
  await page.getByText('Mở trong trình soạn thảo').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page).toHaveURL(origin + workspace)
  await expect(page.locator('.view-lines')).toContainText('print(5)')
})
for (const last of [true, false])
  test(
    'GRADE-01 · Chọn ' + (last ? 'lần cuối' : 'điểm cao nhất') + ' sau phạt và mở đúng bài',
    async ({ page }) => {
      const { aid, submit, student } = await fixture(page, {
        last,
        due: Date.now() - 1000,
        end: Date.now() + 90000,
      })
      const best = await submit(correct, { confirmLate: true })
      expect((await result(student, best.id)).score).toBe(4)
      const recent = await submit(partial, { confirmLate: true })
      expect((await result(student, recent.id)).score).toBeCloseTo(2.4)
      await page.goto('/submissions/' + recent.id)
      await expect(page.getByText('-1,6 điểm so với điểm tốt nhất trước đó')).toBeVisible()
      await page.goto('/grades/' + aid)
      const name = last ? `2,4 · Lần cuối #${recent.id}` : `4 · Cao nhất #${best.id}`
      await page.getByRole('link', { name, exact: true }).click()
      await expect(page).toHaveURL(origin + '/submissions/' + (last ? recent.id : best.id))
    },
  )
test('F32–34 · Lịch mới, nháp hết hiệu lực, gia hạn và đọc lại', async ({ page }) => {
  const { a } = await fixture(page)
  const data = async () => (await (await teacher.get('/api/data')).json())
  const start = (await data()).now
  const save = async (values: Partial<Assignment>, status: number) => {
    const response = await teacher.post('/api/assignments', { data: { ...a, ...values }, headers: { origin } })
    expect(response.status(), await response.text()).toBe(status)
    return response.json()
  }
  const open = start + 15000, due = start + 30000
  for (const invalid of [
    { open: start - 1, due }, { open, due: start - 1 }, { open, due: open },
    { open, due: open - 1 }, { open, due, end: due }, { open, due, end: due - 1 },
  ]) await save(invalid, 400)
  const { id } = await save({ status: 'DRAFT', open: 0, due: 0 }, 200)
  await save({ id, open: 0, due: 0 }, 400)
  await save({ id, status: 'DRAFT', open: start, due }, 400)
  const t = (await data()).now
  const stale = { id, open: t + 1500, due }
  await save({ ...stale, status: 'DRAFT' }, 200)
  const task = { open: t + 1500, due: t + 2200, end: t + 2700, delay: false }
  const created = await save(task, 200)
  await expect.poll(async () => (await data()).now).toBeGreaterThan(t + 3000)
  await save(stale, 400)
  const old = { ...task, id: created.id }
  await save({ ...old, end: t + 2900 }, 400)
  const read = async () => (await data()).assignments.find((x: Assignment) => x.id === old.id)
  expect(await read()).toMatchObject(old)
  await save({ ...old, end: t + 60000 }, 200)
  expect(await read()).toMatchObject({ ...old, end: t + 60000 })
})
test('F44 · Đóng sớm giữ lượt đã nhận, ẩn điểm và không nhận thêm bài', async ({ page }) => {
  const { student, submit, aid, path, a } = await fixture(page, { delay: true })
  const { id } = await submit(correct)
  await post(teacher, `assignments/${aid}/close`, { publishNow: false, reason: 'Hết tiết' })
  expect((await result(teacher, id)).score).toBe(5)
  const held = await (await student.get('/api/submissions/' + id)).json()
  expect(held.status).toBe('HELD')
  expect(held).not.toHaveProperty('score')
  const rejected = await student.post('/api/' + path, {
    data: { aid, source: correct, language: 'py', request: randomUUID() }, headers: { origin },
  })
  expect(rejected.status()).toBe(400)
  const notices = await (await student.get('/api/notifications')).json()
  expect(JSON.stringify(notices)).toContain('Hết tiết')
  expect(JSON.stringify(notices)).not.toContain('công bố điểm')
  await post(teacher, `assignments/${aid}/reopen`, { due: a.due + 60000, end: 0 })
  await post(teacher, `assignments/${aid}/close`, { publishNow: true })
  expect((await result(student, id)).score).toBe(5)
})
test('REPORT-01 · Đọc lại MSSV, điểm số và tổng từ Excel', async ({ page, browser }) => {
  const { aid, submit, student, code } = await fixture(page)
  await result(student, (await submit(partial)).id)
  await page.goto('/grades/' + aid)
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByText('Xuất Excel')).toHaveCount(0)
  const view = await browser.newPage({ storageState: await teacher.storageState() })
  await view.goto(origin + '/teacher/grades/' + aid)
  const download = view.waitForEvent('download')
  await view.getByRole('button', { name: 'Xuất Excel' }).click()
  const file = new ExcelJS.Workbook()
  await file.xlsx.readFile(await (await download).path())
  const sheet = file.worksheets[0]
  expect(sheet.getCell('B1').value).toBe('Tạm thời')
  expect(sheet.getSheetValues()).toContainEqual([undefined, code, expect.any(String), 3, 3, 'Đã chấm'])
  await view.close()
})
test('DASH-01 và RANK-01 · Biên nhận trước hạn, xếp hạng ẩn danh sau khi đóng', async ({ page }) => {
  const end = Date.now() + 16000
  const { student, submit, aid, code } = await fixture(page, {
    due: end,
    delay: true,
    live: true,
    rank: true,
    anonymous: true,
  })
  const first = await submit(partial)
  expect((await result(teacher, first.id)).score).toBe(3)
  const { id } = await submit(correct)
  expect((await result(teacher, id)).score).toBe(5)
  const data = async () => (await student.get('/api/data')).json()
  const hidden = await data()
  expect(hidden.ranks[aid]).toBeUndefined()
  expect(hidden.jobs[0].status).toBe('HELD')
  for (const key of ['score', 'verdict', 'progress', 'results'])
    expect(hidden.jobs[0]).not.toHaveProperty(key)
  await page.goto('/dashboard')
  await page.getByRole('link', { name: 'Bài nộp', exact: true }).click()
  await expect(page).toHaveURL(origin + '/submissions')
  for (const receipt of [first.id, id]) {
    const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: `#${receipt}`, exact: true }) })
    await expect(row.getByText('Đã nhận', { exact: true })).toBeVisible()
  }
  await page.goto('/submissions/' + id)
  await expect(page.getByText(/Đã nhận bài/)).toBeVisible()
  await expect(page.getByText(/điểm tốt nhất trước đó/)).toHaveCount(0)
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible({ timeout: 35000 })
  await expect(page.getByText('+2 điểm so với điểm tốt nhất trước đó')).toBeVisible()
  const ranks = (await data()).ranks[aid]
  expect(JSON.stringify(ranks)).not.toContain(code)
  expect(ranks.find((r: { self: boolean }) => r.self)).toMatchObject({
    rank: 1,
    name: expect.stringMatching(/^Ẩn danh/),
    values: [5, 1, 0],
  })
})
test('RANK-01 · Luyện tập AC hai lần chỉ tính một đề và không cộng điểm lớp', async ({ page }) => {
  const { student, aid, pid, path, a } = await fixture(page)
  const { problems } = await (await teacher.get('/api/data')).json()
  const problem = problems.find((p: { id: number }) => p.id === pid)
  await post(teacher, 'problems', { ...problem, status: 'PUBLIC', classIds: [a.classId] })
  for (let i = 0; i < 2; i++) {
    const { id } = await post(student, path, {
      request: randomUUID(),
      language: 'py',
      source: correct,
    })
    expect((await result(student, id)).score).toBe(100)
  }
  const { jobs, ranks } = await (await student.get('/api/data')).json()
  expect(jobs.filter((j: Job) => j.aid === aid)).toHaveLength(0)
  expect(ranks[0].find((r: { self: boolean }) => r.self).values[0]).toBe(1)
  await page.goto('/grades/' + aid)
  await expect(page.getByText('Chưa nộp', { exact: true })).toBeVisible()
})

test('LeetCode 1480 · Chấm tổng lũy kế bằng stdin và stdout', async () => {
  const { problems } = await (await teacher.get('/api/data')).json()
  const p = problems.find((item: { slug: string }) => item.slug === 'lc-1480-running-sum-of-1d-array')
  const { id } = await post(teacher, 'problems/' + p.id + '/submissions', {
    request: randomUUID(),
    language: 'py',
    source: 'from itertools import accumulate\ninput()\nprint(*accumulate(map(int, input().split())))',
  })
  const job = await result(teacher, id)
  expect(job.verdict).toBe('AC')
  expect(job.results).toHaveLength(8)
})

test('TEST-01 · Chấm chính xác stdin và stdout rỗng đã xác nhận', async () => {
  const { id } = await post(teacher, 'problems', {
    ...initialProblem,
    title: 'Sao chép nguyên văn',
    slug: 'empty-' + randomUUID(),
    status: 'PRIVATE',
    statement: 'Chép nguyên văn stdin sang stdout.',
    exact: true,
    tests: [
      { input: '', expected: '', emptyInput: true, emptyOutput: true, sample: true, weight: 1 },
      { input: 'abc', expected: 'abc', sample: false, weight: 1 },
    ],
  })
  const submit = (source: string) =>
    post(teacher, 'problems/' + id + '/submissions', { source, language: 'py', request: randomUUID() })
  const copy = 'import sys; sys.stdout.write(sys.stdin.read())'
  expect((await result(teacher, (await submit(copy)).id)).verdict).toBe('AC')
  expect((await result(teacher, (await submit(copy + ' or print()')).id)).verdict).toBe('WA')
})

test('PROBLEM-03 · Giảng viên thử lời giải trên bộ test đã lưu', async ({ page, browser }) => {
  const { pid, student } = await fixture(page)
  const view = await browser.newPage({ storageState: await teacher.storageState() })
  await view.goto(origin + '/teacher/problems/' + pid + '/edit')
  await view.getByRole('link', { name: 'Thử đề đã lưu' }).click()
  await writeCode(view, correct)
  await view.getByRole('button', { name: 'Nộp bài' }).click()
  await expect(view.getByText(/2 \/ 2 test đạt/)).toBeVisible({ timeout: 20000 })
  await expect(view.getByText('Accepted', { exact: true })).toBeVisible()
  expect((await (await student.get('/api/data')).json()).jobs).toHaveLength(0)
  await view.close()
})
test('SUBMISSION-02 · Sinh viên khác không đọc được mã và kết quả', async ({ page, browser }) => {
  const { submit, student } = await fixture(page)
  const { id } = await submit(correct)
  await result(student, id)
  const peer = await browser.newPage({ baseURL: origin })
  await post(peer.request, 'auth/login', {
    email: 'student@demo.vn',
    password: process.env.DEMO_PASSWORD || 'MiniJudge@123',
  })
  const response = await peer.request.get('/api/submissions/' + id)
  expect(response.status()).toBe(403)
  expect(await response.text()).not.toContain(correct)
  await peer.goto('/submissions/' + id)
  await expect(peer.getByRole('alert')).toContainText('quyền')
  await expect(peer.locator('.monaco-editor')).toHaveCount(0)
  await peer.close()
})
test('ASSIGNMENT-02 · Không nhận sau hạn và giữ bản nháp để xem lại', async ({ page }) => {
  const { student, aid, path, workspace } = await fixture(page, { due: Date.now() - 1000, review: true })
  await page.goto(workspace)
  await writeCode(page, correct)
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeDisabled()
  const res = await student.post('/api/' + path, {
    headers: { origin },
    data: { source: correct, aid, language: 'py', request: randomUUID() },
  })
  expect(res.status()).toBe(400)
  expect((await res.json()).message).toContain('hết hạn')
  await page.reload()
  await expect(page.locator('.view-lines')).toContainText('print(sum')
  expect((await (await student.get('/api/data')).json()).jobs).toHaveLength(0)
})
test('SUBMISSION-03 · Đổi mã không gán kết quả trước cho bản mới', async ({ page }) => {
  const { workspace } = await fixture(page)
  await page.goto(workspace)
  await writeCode(page, correct)
  await page.getByRole('button', { name: 'Nộp bài' }).click()
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible({ timeout: 20000 })
  await writeCode(page, partial)
  await expect(page.getByText(/phiên bản mã trước/)).toBeVisible()
})
test('ASSIGNMENT-02 · Nộp muộn cần xác nhận cả khi dùng phím tắt', async ({ page }) => {
  const { workspace, student } = await fixture(page, { due: Date.now() - 1000, end: Date.now() + 90000 })
  await page.goto(workspace)
  await writeCode(page, correct)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('dialog')).toContainText('20%')
  await page.keyboard.press('Escape')
  expect((await (await student.get('/api/data')).json()).jobs).toHaveLength(0)
  await page.keyboard.press('Control+Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByText(/4 \/ 5 điểm/)).toBeVisible({ timeout: 20000 })
})
