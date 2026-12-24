import { randomUUID } from 'node:crypto'
import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { initialAssignment, initialProblem, type Assignment, type Problem } from '../src/shared/model'

const unavailable = /Không tìm thấy nội dung hoặc bạn chưa được cấp quyền/
const day = 86400000
const name = (label: string) => `${label} ${randomUUID().slice(0, 8)}`
const localTime = (time: number) => new Date(time + 7 * 3600000).toISOString().slice(0, 16)

let teacher: Awaited<ReturnType<BrowserContext['cookies']>>
let student: typeof teacher
let classId:number

test.beforeAll(async ({ playwright, baseURL }) => {
  async function signIn(role: 'teacher' | 'student') {
    const request = await playwright.request.newContext({ baseURL })
    try {
      const response = await request.post('/api/auth/login', {
        headers: { Origin: new URL(baseURL!).origin },
        data: { email: role === 'teacher' ? 'anhnm@email.com' : 'huytg@email.com', password: 'MiniJudge@123' },
      })
      await expect(response).toBeOK()
      if(role==='teacher'){
        const response=await request.get('/api/classes')
        await expect(response).toBeOK()
        const legacy=(await response.json()).find((c:{code:string})=>c.code==='NMLT01')
        expect(legacy?.id).toBeGreaterThan(0)
        classId=legacy.id
      }
      return (await request.storageState()).cookies
    } finally {
      await request.dispose()
    }
  }
  teacher = await signIn('teacher')
  student = await signIn('student')
})

test.beforeEach(async ({ context }) => {
  await context.addCookies(teacher)

})

async function confirmDialog(page: Page, name = 'Xác nhận') {
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
}

async function reopenProblem(page: Page, title: string) {
  await expect(page).toHaveURL((url) => url.pathname === '/teacher/problems' && (!url.search || url.searchParams.get('q') === title))
  await page.getByRole('searchbox').fill(title)
  await page.getByRole('row').filter({ hasText: title }).getByRole('link').click()
  await expect(page).toHaveURL(/\/problems\/\d+\/edit$/)
  await expect(page.getByLabel('Tên đề', { exact: true })).toHaveValue(title)
}

async function asStudent(context: BrowserContext) {
  await context.clearCookies()
  await context.addCookies(student)
}

async function saveRecord(page: Page, endpoint: 'problems' | 'assignments', data: Problem | (Assignment & {classId:number})) {
  const response = await page.request.post('/api/' + endpoint, {
    headers: { Origin: new URL(page.url()).origin },
    data,
  })
  await expect(response).toBeOK()
  return ((await response.json()) as { id: number }).id
}

async function seedProblem(page: Page, title: string, status: Problem['status'] = 'PRIVATE') {
  const problem: Problem = {
    ...initialProblem,
    title,
    slug: 'catalog-' + randomUUID(),
    statement: '## Yêu cầu\nIn kết quả.',
    status,
    classIds: status === 'PUBLIC' ? [classId] : [],
    tests: [
      { input: '1', expected: '2', sample: true, weight: 2 },
      { input: 'Dữ liệu ẩn', expected: 'Kết quả ẩn', sample: false, weight: 3 },
    ],
  }
  return { ...problem, id: await saveRecord(page, 'problems', problem) }
}

async function createProblem(page: Page, title: string) {
  await page.goto('/teacher/problems/new')
  await page.getByLabel('Tên đề', { exact: true }).fill(title)
}

async function rejectLanguage(page: Page, pid: number, language: string, aid?: number) {
  for (const route of ['run', 'submissions']) {
    const response = await page.request.post('/api/problems/' + pid + '/' + route, {
      headers: { origin: new URL(page.url()).origin },
      data: { language, aid, source: 'print(2)', request: randomUUID() },
    })
    expect(response.status()).toBe(400)
    expect((await response.json()).message).toContain('ngôn ngữ')
  }
}

test('Sinh viên tìm bài LeetCode tiếng Việt và xem ví dụ', async ({ page, context }) => {
  await asStudent(context)
  await page.goto('/problems')
  await page.getByRole('searchbox').fill('LC 1480')
  await page.getByRole('link', { name: /LC 1480 · Tổng lũy kế/ }).click()
  await expect(page.getByText(/tính tổng từ phần tử đầu/)).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Ví dụ \d+$/ })).toHaveCount(3)
  await expect(page.getByRole('link', { name: /Bài gốc trên LeetCode/ })).toHaveAttribute(
    'href',
    'https://leetcode.com/problems/running-sum-of-1d-array/',
  )
})

test('Đề mới · chỉ Python, không có lớp hoặc mã mẫu bắt buộc', async ({ page, context }) => {
  await createProblem(page, name('Chỉ Python'))
  await expect(page.getByText(/Phương thức của Solution/)).toHaveCount(0)
  await page.getByLabel('Ngôn ngữ cho phép').selectOption('py')
  await expect(page.getByLabel(/Mã mẫu Python/)).toHaveValue('')
  await expect(page.getByLabel(/Mã mẫu C\+\+/)).toHaveCount(0)
  await page.getByLabel('Nội dung Markdown').fill('In số 2')
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Thêm test' }).click()
    await page.getByRole('checkbox', { name: 'Input rỗng' }).nth(i).check()
    await page.getByRole('textbox', { name: 'Output' }).nth(i).fill('2')
  }
  await page.getByRole('switch', { name: 'Công khai' }).click()
  await page.getByRole('checkbox', { name: /^NMLT01 ·/ }).check()
  const saved = page.waitForResponse('**/api/problems')
  await page.getByRole('button', { name: 'Xuất bản công khai', exact: true }).click()
  await confirmDialog(page)
  await expect(page).toHaveURL(/\/teacher\/problems$/)
  const pid = (await (await saved).json()).id
  const bad = await page.request.post('/api/assignments', {
    headers: { origin: new URL(page.url()).origin },
    data: {
      ...initialAssignment,
      classId,
      title: name('Sai ngôn ngữ'),
      items: [{ pid, max: 10, language: 'cpp' }],
    },
  })
  expect(bad.status()).toBe(400)
  await asStudent(context)
  await page.goto('/problems/' + pid)
  await expect(page.getByLabel('Ngôn ngữ')).toBeDisabled()
  await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('py')
  await expect(page.locator('.view-line')).toHaveText([''])
  await rejectLanguage(page, pid, 'cpp')
  await page.locator('.view-lines').first().click()
  await page.keyboard.insertText('print(2)')
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeEnabled()
})

test('Giao bài · chỉ định riêng C++ và Python theo từng đề, giữ quyền chọn khi luyện tập', async ({
  page,
  context,
}) => {
  await page.goto(`/teacher/classes/${classId}/assignments`)
  const prefix = name('Chọn ngôn ngữ')
  const p = await seedProblem(page, prefix + ' A', 'PUBLIC')
  const q = await seedProblem(page, prefix + ' B')
  await page.goto(`/teacher/classes/${classId}/assignments/new`)
  await page.getByLabel('Tên bài thực hành').fill(prefix)
  test.setTimeout(115000)
  const opens = Math.ceil((Date.now()+15000)/60000)*60000
  await page.getByLabel('Mở lúc').fill(localTime(opens))
  await page.getByLabel('Hạn nộp').fill(localTime(Date.now() + day))
  await page.getByPlaceholder('Tìm đề đã xuất bản').fill(prefix)
  for (const [problem, language] of [
    [p, 'cpp'],
    [q, 'py'],
  ] as const) {
    await page.getByRole('button', { name: problem.title, exact: true }).click()
    await page.getByLabel('Ngôn ngữ cho ' + problem.title).selectOption(language)
  }
  await page.getByRole('button', { name: 'Giao bài', exact: true }).click()
  await confirmDialog(page, 'Giao bài')
  await expect(page).toHaveURL(/assignments\/\d+$/)
  const aid = Number(page.url().split('/').at(-1))
  await expect.poll(()=>Date.now(),{timeout:80000}).toBeGreaterThan(opens)
  await asStudent(context)
  await page.goto('/assignments/' + aid)
  await expect(page.getByRole('row').filter({ hasText: p.title })).toContainText('C++')
  for (const [problem, language] of [
    [p, 'cpp'],
    [q, 'py'],
  ] as const) {
    await page.goto('/assignments/' + aid + '/problems/' + problem.id)
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue(language)
    await expect(page.getByLabel('Ngôn ngữ')).toBeDisabled()
    await rejectLanguage(page, problem.id, language === 'cpp' ? 'py' : 'cpp', aid)
  }
  await page.goto('/problems/' + p.id)
  await expect(page.getByLabel('Ngôn ngữ')).toBeEnabled()
})

test('PROBLEM-01 · save a draft and find it by code, status, and difficulty', async ({ page }) => {
  const title = name('Bài tập nháp')
  const code = 'draft-' + randomUUID()
  await createProblem(page, title)
  await page.getByLabel('Mã đề').fill(code)
  await page.getByLabel('Độ khó').selectOption('Khó')
  await page.getByLabel('Thời gian (ms)').fill('1500')
  await page.getByLabel('Bộ nhớ (MB)').fill('128')
  await page.getByLabel('Ngôn ngữ cho phép').selectOption('py')
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page).toHaveURL(/\/teacher\/problems$/)

  await page.getByRole('searchbox').fill(code)
  const saved = page.getByRole('row').filter({ hasText: title })
  await expect(saved).toContainText('Bản nháp')
  await page.getByRole('combobox', { name: 'Độ khó' }).selectOption('Dễ')
  await expect(saved).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Độ khó' }).selectOption('Khó')
  await page.getByRole('combobox', { name: 'Trạng thái' }).selectOption('PUBLIC')
  await expect(saved).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Trạng thái' }).selectOption('DRAFT')
  await saved.getByRole('link').click()
  await expect(page.getByLabel('Mã đề')).toHaveValue(code)
  await expect(page.getByLabel('Thời gian (ms)')).toHaveValue('1500')
  await expect(page.getByLabel('Bộ nhớ (MB)')).toHaveValue('128')
  await expect(page.getByLabel('Ngôn ngữ cho phép')).toHaveValue('py')
})

test('TEST-01 · edit test cases and require positive weights before publishing', async ({
  page,
  context,
}) => {
  const title = name('Ví dụ rỗng')
  await createProblem(page, title)
  await page.getByLabel('Nội dung Markdown').fill('## In kết quả\nĐọc dữ liệu.')
  const add = page.getByRole('button', { name: 'Thêm test' })
  await add.click()
  await add.click()
  await add.click()
  await page.getByLabel('Input', { exact: true }).nth(2).fill('Test sẽ xóa')
  await page.getByRole('button', { name: 'Xóa test' }).nth(2).click()
  await expect(page.getByLabel('Input', { exact: true })).toHaveCount(2)
  await page.getByLabel('Input', { exact: true }).nth(1).fill('Dữ liệu ẩn')
  await page.getByLabel('Output', { exact: true }).nth(1).fill('Kết quả ẩn')
  const weights = page.getByLabel('Trọng số', { exact: true })
  await weights.nth(0).fill('3')
  await expect(page.getByRole('heading', { name: /Tổng trọng số 4/ })).toBeVisible()
  await expect(page.getByText(/\b75%/)).toBeVisible()
  await expect(page.getByText(/\b25%/)).toBeVisible()
  await weights.nth(0).fill('0')
  await weights.nth(1).fill('0')
  await page.getByRole('switch', { name: 'Công khai' }).click()
  await page.getByRole('checkbox', { name: /^NMLT01 ·/ }).check()
  const publish = page.getByRole('button', { name: 'Xuất bản công khai', exact: true })
  await publish.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('tổng trọng số dương')
  await page.getByRole('button', { name: 'Đặt tất cả về 1' }).click()
  await expect(page.getByRole('heading', { name: /Tổng trọng số 2/ })).toBeVisible()
  await expect(page.getByText(/\b50%/)).toHaveCount(2)
  await publish.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Input test 1')
  const emptyInput = page.getByRole('checkbox', { name: 'Input rỗng' })
  await emptyInput.check()
  await publish.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Output test 1')
  const input = page.getByRole('textbox', { name: 'Input', exact: true }).first()
  await input.fill('123')
  await input.clear()
  await expect(emptyInput).not.toBeChecked()
  await emptyInput.check()
  await page.getByRole('checkbox', { name: 'Output rỗng' }).check()
  await publish.click()
  await confirmDialog(page)
  await expect(page).toHaveURL(/\/teacher\/problems$/)
  await asStudent(context)
  await page.goto('/problems')
  await page.getByRole('searchbox').fill(title)
  await page.getByRole('row').filter({ hasText: title }).getByRole('link').click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByText('(rỗng)', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Dữ liệu ẩn', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Kết quả ẩn', { exact: true })).toHaveCount(0)
})

test('PROBLEM-02 · restrict visibility, archive, and restore a published problem', async ({
  page,
  context,
}) => {
  await page.goto('/teacher/problems')
  const problem = await seedProblem(page, name('Đổi quyền xem'), 'PUBLIC')
  await page.goto(`/teacher/problems/${problem.id}/edit`)
  await page.getByRole('switch', { name: 'Công khai' }).click()
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await confirmDialog(page)
  await reopenProblem(page, problem.title)
  await expect(page.getByText('Riêng tư', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Lưu trữ', exact: true }).click()
  await confirmDialog(page)
  await reopenProblem(page, problem.title)
  await expect(page.getByRole('button', { name: 'Khôi phục' })).toBeVisible()
  await page.goto(`/teacher/classes/${classId}/assignments/new`)
  await page.getByPlaceholder('Tìm đề đã xuất bản').fill(problem.title)
  await expect(page.getByRole('button', { name: problem.title, exact: true })).toHaveCount(0)
  await page.goto(`/teacher/problems/${problem.id}/edit`)
  await page.getByRole('button', { name: 'Khôi phục' }).click()
  await confirmDialog(page)
  await reopenProblem(page, problem.title)
  await expect(page.getByText('Riêng tư', { exact: true })).toBeVisible()
  await asStudent(context)
  await page.goto('/problems')
  await page.getByRole('searchbox').fill(problem.title)
  await expect(page.getByRole('row').filter({ hasText: problem.title })).toHaveCount(0)
  await page.goto(`/problems/${problem.id}`)
  await expect(page.getByText(unavailable)).toBeVisible()
})

test('PROBLEM-02 · explain why a problem in an active assignment cannot be archived', async ({
  page,
}) => {
  await page.goto('/teacher/problems')
  const problem = await seedProblem(page, name('Đề đang được giao'))
  const now = Date.now()
  await saveRecord(page, 'assignments', {
    ...initialAssignment,
      classId,
    title: name('Đang mở'),
    status: 'ASSIGNED',
    open: now + 5000,
    due: now + day,
    items: [{ pid: problem.id, max: 10 }],
  })
  await page.goto(`/teacher/problems/${problem.id}/edit`)
  await page.getByRole('button', { name: 'Lưu trữ', exact: true }).click()
  await confirmDialog(page)
  await expect(page.getByRole('alert')).toContainText('Đề thuộc bài thực hành chưa kết thúc')
  await expect(page.getByText('Riêng tư', { exact: true })).toBeVisible()
})

test('PROBLEM-03 · preview Markdown and duplicate a published problem as a draft', async ({ page }) => {
  await page.goto('/teacher/problems')
  const problem = await seedProblem(page, name('Bản gốc'), 'PUBLIC')
  await page.goto(`/teacher/problems/${problem.id}/edit`)
  await expect(page.getByRole('heading', { name: 'Yêu cầu' })).toBeVisible()
  await page
    .getByLabel('Nội dung Markdown')
    .fill('## Yêu cầu\n\n<mark>Dòng HTML thô</mark>\n\n**In kết quả.**')
  await expect(page.getByText('In kết quả.', { exact: true })).toBeVisible()
  await expect(page.locator('article mark')).toHaveCount(0)
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  await confirmDialog(page)
  await reopenProblem(page, problem.title + ' (bản sao)')
  await expect(page.getByLabel('Tên đề', { exact: true })).toHaveValue(problem.title + ' (bản sao)')
  await expect(page.getByText('Bản nháp', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Trọng số', { exact: true }).nth(0)).toHaveValue('2')
  await expect(page.getByLabel('Trọng số', { exact: true }).nth(1)).toHaveValue('3')
  await expect(page.getByLabel('Loại test').nth(1)).toHaveValue('0')
  await page.goto(`/teacher/problems/${problem.id}/edit`)
  await expect(page.getByLabel('Tên đề', { exact: true })).toHaveValue(problem.title)
})

test('ASSIGNMENT-01 and ASSIGNMENT-03 · author, reorder, edit, assign, and extend a draft', async ({
  page,
}) => {
  await page.goto(`/teacher/classes/${classId}/assignments`)
  const prefix = name('Đề thực hành')
  const first = await seedProblem(page, prefix + ' A', 'PUBLIC')
  const second = await seedProblem(page, prefix + ' B')
  await seedProblem(page, prefix + ' C', 'DRAFT')
  const title = name('Bài thực hành')
  const now = Date.now()
  await page.goto(`/teacher/classes/${classId}/assignments/new`)
  await page.getByLabel('Tên bài thực hành').fill(title)
  await page.getByLabel('Mở lúc').fill(localTime(now + 3600000))
  await page.getByLabel('Hạn nộp').fill(localTime(now + day))
  await page.getByLabel('Giới hạn lượt mỗi đề').fill('3')
  await page.getByRole('checkbox', { name: 'Lấy lần cuối thay vì điểm cao nhất' }).check()
  await page.getByPlaceholder('Tìm đề đã xuất bản').fill(prefix)
  await expect(page.getByRole('button', { name: prefix + ' C', exact: true })).toHaveCount(0)
  const pickFirst = page.getByRole('button', {
    name: first.title,
    exact: true,
  })
  await pickFirst.click()
  await expect(pickFirst).toHaveCount(0)
  await expect(page.getByText('Đã công khai', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: second.title, exact: true }).click()
  await page.getByRole('button', { name: 'Chia đều 10 điểm' }).click()
  await expect(page.getByLabel('Điểm tối đa').nth(0)).toHaveValue('5')
  await expect(page.getByLabel('Điểm tối đa').nth(1)).toHaveValue('5')
  await page.getByRole('button', { name: 'Đưa lên' }).nth(1).click()
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/assignments')) writes.push(r.url())
  })
  await page.getByLabel('Chỉ công bố sau khi đóng').check()
  await page.getByRole('button', { name: 'Xem trước' }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(page.getByText(/Lấy lần cuối.*3 lượt mỗi đề.*Công bố sau khi đóng/)).toBeVisible()
  await expect(page.getByRole('row').nth(1)).toContainText(second.title)
  await expect(page.getByRole('row').nth(2)).toContainText(first.title)
  await expect(page.getByRole('cell', { name: '5', exact: true })).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Làm bài' }).first()).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Xem đề' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click()
  expect(writes).toHaveLength(0)
  await expect(page.getByLabel('Tên bài thực hành')).toHaveValue(title)
  await expect(page.getByLabel('Chỉ công bố sau khi đóng')).toBeChecked()
  await page.getByLabel('Chỉ công bố sau khi đóng').uncheck()
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(page.getByText('Bản nháp', { exact: true })).toBeVisible()
  await expect(page.getByRole('row').nth(1)).toContainText(second.title)
  await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click()
  await page.getByLabel('Điểm tối đa').nth(0).fill('6')
  await expect(page.getByLabel('Hạn muộn')).toHaveCount(0)
  await page.getByRole('button', { name: 'Giao bài', exact: true }).click()
  await confirmDialog(page, 'Giao bài')
  await expect(page.getByText('Sắp mở', { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: second.title })
      .getByRole('cell', { name: '6', exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/Lấy lần cuối.*3 lượt mỗi đề/)).toBeVisible()
  await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click()
  await expect(page.getByLabel('Mở lúc')).toBeDisabled()
  await expect(page.getByLabel('Tên bài thực hành')).toBeDisabled()
  await page.getByLabel('Hạn nộp').fill(localTime(now))
  await page.getByRole('button', { name: 'Gia hạn' }).click()
  await expect(page.getByRole('alert')).toContainText('Chỉ được gia hạn')
  await page.getByLabel('Hạn nộp').fill(localTime(now + 2 * day))
  await page.getByRole('button', { name: 'Gia hạn' }).click()
  await confirmDialog(page, 'Gia hạn')
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Chỉnh sửa', exact: true }).click()
  await expect(page.getByLabel('Hạn nộp')).toHaveValue(localTime(now + 2 * day))
})

test('ASSIGNMENT-03 · archive a closed assignment and duplicate its configuration', async ({
  page,
  context,
}) => {
  await page.goto(`/teacher/classes/${classId}/assignments`)
  const problem = await seedProblem(page, name('Đề đã giao'))
  const now = Date.now()
  const assignment = {
    ...initialAssignment,
      classId,
    title: name('Bài đã đóng'),
    status: 'ASSIGNED',
    open: now + 2000,
    due: now + 5000,
    items: [{ pid: problem.id, max: 7 }],
  } satisfies Assignment & {classId:number}
  const id = await saveRecord(page, 'assignments', assignment)
  await expect.poll(() => Date.now(), { timeout: 7000 }).toBeGreaterThan(assignment.due)
  await page.goto(`/teacher/classes/${classId}/assignments/${id}/edit`)
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  await expect(page.getByRole('dialog')).toContainText('không giữ lịch')
  await confirmDialog(page, 'Nhân bản')
  const copyTitle = assignment.title + ' (bản sao)'
  await expect(page.getByRole('heading', { name: copyTitle, exact: true })).toBeVisible()
  const copyPath = new URL(page.url()).pathname.replace('/teacher', '')
  await expect(page.getByText('Bản nháp', { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: problem.title })
      .getByRole('cell', { name: '7', exact: true }),
  ).toBeVisible()
  await page.goto(`/teacher/classes/${classId}/assignments/${id}/edit`)
  await page.getByRole('button', { name: 'Lưu trữ' }).click()
  await confirmDialog(page, 'Lưu trữ')
  await expect(page.getByText('Lưu trữ', { exact: true })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: problem.title })).toBeVisible()
  await asStudent(context)
  await page.goto(copyPath)
  await expect(page.getByText(unavailable)).toBeVisible()
  await page.goto(`/assignments/${id}`)
  await expect(page.getByRole('heading', { name: assignment.title, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /Xem đề|Làm bài/ })).toHaveCount(0)
})

test('ASSIGNMENT-02 · hide scheduled problems and open private problems only in their active assignment', async ({
  page,
  context,
}) => {
  await page.goto(`/teacher/classes/${classId}/assignments`)
  const future = await seedProblem(page, name('Đề sắp mở'))
  const active = await seedProblem(page, name('Đề đang mở'))
  const now = Date.now()
  const futureTitle = name('Lịch giao bài')
  const scheduledId = await saveRecord(page, 'assignments', {
    ...initialAssignment,
      classId,
    title: futureTitle,
    status: 'ASSIGNED',
    open: now + day,
    due: now + 2 * day,
    items: [{ pid: future.id, max: 10 }],
  })
  const activeTitle = name('Bài đang mở')
  const activeId = await saveRecord(page, 'assignments', {
    ...initialAssignment,
      classId,
    title: activeTitle,
    status: 'ASSIGNED',
    open: now + 3000,
    due: now + day,
    items: [{ pid: active.id, max: 10 }],
  })
  await asStudent(context)
  await page.goto(`/classes/${classId}/assignments`)
  await page.getByRole('searchbox').fill(futureTitle)
  await page.getByRole('link', { name: futureTitle, exact: true }).click()
  await expect(page.getByRole('heading', { name: futureTitle, exact: true })).toBeVisible()
  await expect(page.getByText('Sắp mở', { exact: true })).toBeVisible()
  await expect(page.getByText(future.title, { exact: true })).toHaveCount(0)
  await page.goto(`/assignments/${scheduledId}/problems/${future.id}`)
  await expect(page.getByText(unavailable)).toBeVisible()
  await page.goto(`/problems/${active.id}`)
  await expect(page.getByText(unavailable)).toBeVisible()
  await expect.poll(()=>Date.now()).toBeGreaterThan(now+3000)
  await page.goto(`/assignments/${activeId}`)
  await page
    .getByRole('row')
    .filter({ hasText: active.title })
    .getByRole('link', { name: 'Làm bài' })
    .click()
  await expect(page.getByRole('heading', { name: active.title, exact: true })).toBeVisible()
})

test('F12 lưu lựa chọn công khai nhưng giữ kín bản nháp', async ({ page, context }) => {
  const title = name('Lựa chọn khi xuất bản')
  await createProblem(page, title)
  const visibility = page.getByRole('switch', { name: 'Công khai' })
  await expect(visibility).not.toBeChecked()
  for (const planned of [true, false, true]) {
    await visibility.click()
    const saved = page.waitForRequest('**/api/problems')
    await page.getByRole('button', { name: 'Lưu nháp' }).click()
    expect((await saved).postDataJSON()).toMatchObject({ status: 'DRAFT', publishPublic: planned })
    await reopenProblem(page, title)
    await page.reload()
    await expect(visibility).toBeChecked({ checked: planned })
  }
  const id = page.url().split('/').at(-2)
  const parent = page.getByRole('navigation', { name: 'Đường dẫn' }).getByRole('link', { name: 'Ngân hàng đề' })
  await visibility.click()
  await parent.click()
  await expect(page.getByRole('dialog')).toContainText('Bỏ thay đổi chưa lưu?')
  await page.keyboard.press('Escape')
  await visibility.click()
  await parent.click()
  await expect(page).toHaveURL((url) => url.pathname === '/teacher/problems' && url.searchParams.get('q') === title)
  await expect(page.getByRole('searchbox')).toHaveValue(title)
  await asStudent(context)
  await page.goto('/problems/' + id)
  await expect(page.getByText(unavailable)).toBeVisible()
})

test('F41–52 đóng sớm, mở lại và công bố điểm qua thông báo thật', async ({page,context})=>{
  await page.goto('/teacher/classes/'+classId+'/assignments')
  const problem = await seedProblem(page,name('Đề đóng sớm'))
  const open=Date.now()+2000
  const title=name('Thực hành đóng sớm')
  const id=await saveRecord(page,'assignments',{...initialAssignment,classId,title,status:'ASSIGNED',delay:true,open,due:open+day,items:[{pid:problem.id,max:10}]})
  const path='/teacher/classes/'+classId+'/assignments/'+id
  await expect.poll(()=>Date.now()).toBeGreaterThan(open)
  await page.goto(path+'/edit')
  const close=page.getByRole('button',{name:'Đóng ngay'})
  await close.click()
  const modal=page.getByRole('dialog')
  await expect(modal.getByRole('checkbox')).not.toBeChecked()
  await modal.getByLabel('Lý do').fill('Đã hoàn tất nội dung')
  await confirmDialog(page,'Đóng ngay')
  await expect(page).toHaveURL(path)
  await expect(page.getByText(/Đã đóng lúc/)).toBeVisible()
  await page.goto(path+'/edit')
  await page.getByRole('button',{name:'Mở lại'}).click()
  await confirmDialog(page,'Mở lại')
  await expect(page).toHaveURL(path)
  await expect(page.getByText('Đang mở',{exact:true})).toBeVisible()
  await page.goto(path+'/edit')
  await close.click()
  await modal.getByRole('checkbox').check()
  await confirmDialog(page,'Đóng ngay')
  await expect(page).toHaveURL(path)
  await page.goto(path+'/edit')
  await expect(page.getByText(/Đã công bố kết quả trì hoãn/)).toBeVisible()
  await expect(page.getByRole('button',{name:'Mở lại'})).toHaveCount(0)
  await asStudent(context)
  await page.goto('/notifications')
  const cards=page.locator('section').filter({hasText:title})
  await expect(cards.filter({hasText:'Đã hoàn tất nội dung'})).toHaveCount(1)
  await expect(cards.filter({hasText:'Đã đến thời điểm công bố điểm'})).toHaveCount(1)
  await page.getByRole('button',{name:'Đánh dấu tất cả đã đọc'}).click()
  await expect(page.getByRole('button',{name:'Đánh dấu tất cả đã đọc'})).toBeDisabled()
  await page.reload()
  await expect(cards.first().getByText('Đã đọc',{exact:true})).toBeVisible()
})

test('T14 tự cập nhật mở, hạn muộn, đóng và công bố theo giờ máy chủ',async({page,context})=>{
 test.setTimeout(52000)
 await page.goto('/teacher/classes/'+classId+'/assignments')
 const problem=await seedProblem(page,name('T14'))
 const open=Date.now()+4500
 const id=await saveRecord(page,'assignments',{...initialAssignment,classId,title:name('T14'),status:'ASSIGNED',open,delay:true,due:open+6000,end:open+12000,items:[{pid:problem.id,max:10}]})
 await asStudent(context)
 await page.goto('/assignments/'+id)
 await expect(page.getByText('Sắp mở',{exact:true})).toBeVisible()
 await expect(page.getByRole('link',{name:'Làm bài'})).toBeVisible({timeout:7300})
 expect(Date.now()-open).toBeLessThan(3000)
 await expect(page.getByText('Nộp muộn',{exact:true})).toBeVisible({timeout:9000})
 expect(Date.now()-open-6000).toBeLessThan(3000)
 const grades=page.locator('a[href$="/grades/'+id+'"]')
 await expect(grades).toHaveCount(0)
 await expect(page.getByText('Đã đóng',{exact:true})).toBeVisible({timeout:9000})
 await expect(grades).toBeVisible()
 expect(Date.now()-open-12000).toBeLessThan(3000)
})
