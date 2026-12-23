import { test, expect, type Page } from '@playwright/test'

async function account(page: Page, role: string, data = {}) {
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 7, name: 'Minh An', role, status: 'ACTIVE' } }),
  )
  await page.route('**/api/data', (r) =>
    r.fulfill({
      json: {
        classes: [],
        jobs: [],
        assignments: [],
        problems: [],
        ranks: {},
        users: [],
        now: Date.now(),
        ...data,
      },
    }),
  )
}

for (const role of ['student', 'instructor']) {
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
  ])
    test('C01–03 menu bàn phím ' + role + width, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await account(page, role)
      await page.goto(role === 'student' ? '/dashboard' : '/teacher/dashboard')
      const toggle = page.locator('header button').first()
      await toggle.press('Enter')
      const drawer = page.locator('aside')
      await expect(drawer).toBeVisible()
      await expect(drawer.locator('a[href="/profile"]')).toHaveCount(0)
      await expect(drawer.getByRole('button', { name: 'Đăng xuất' })).toBeVisible()
      await expect(page.locator('header a[href="/profile"]')).toHaveCount(1)
      await expect(drawer).toHaveAttribute('id', (await toggle.getAttribute('aria-controls'))!)
      await page.keyboard.press('Tab')
      await expect(drawer.locator(':focus')).toHaveCount(1)
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      const stops = drawer.locator('button:visible,a:visible')
      await stops.last().focus()
      await page.keyboard.press('Tab')
      await expect(stops.first()).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(stops.last()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(toggle).toBeFocused()
      await expect(toggle).toHaveAccessibleName('Mở menu')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator('header .identity')).toHaveAccessibleName(/Minh An/)
      await page.setViewportSize({ width: 1366, height: 768 })
      await expect(toggle).toHaveAccessibleName('Thu gọn thanh bên')
      await toggle.click()
      await expect(toggle).toHaveAccessibleName('Mở rộng thanh bên')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    })
}

const classroom = {
  id: 21,
  code: 'CPP',
  name: 'Lập trình',
  status: 'ACTIVE',
  instructorName: 'Minh An',
  memberCount: 3,
}
const problem = {
  id: 7,
  ownerId: 7,
  title: 'Tổng hai số nguyên rất dài '.repeat(7),
  slug: 'sum',
  difficulty: 'Dễ',
  tags: 'Toán học, Mảng, Lập trình động '.repeat(4),
  status: 'PUBLIC',
  practiceAllowed: true,
  languages: ['cpp', 'py', 'java', 'js', 'ts', 'rust'],
  solved: 'Chưa thử',
}
const assignment = {
  id: 12,
  classId: 21,
  title: 'Bài sắp đến hạn',
  status: 'ASSIGNED',
  open: Date.now() - 60000,
  due: Date.now() + 3600000,
  items: [{ pid: 7, max: 10 }],
}
const data = {
  classes: [classroom],
  assignments: [assignment],
  problems: [problem],
  requestCount: 1,
  attemptsUsed: {},
  jobs: [],
  ranks: {},
}
test('C07 C17 C27 ngân hàng đề dài', async ({ page }) => {
  await account(page, 'student', data)
  await page.goto('/problems')
  const row = page.locator('tbody tr')
  await expect(row).toBeVisible()
  await expect(row.locator('td:last-child svg')).toBeInViewport({ ratio: 1 })
  await expect(row.getByText('Chưa đủ dữ liệu')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  const link = row.getByRole('link')
  await expect(link).toHaveAccessibleName(/Tổng hai số nguyên rất dài/)
  const height = await link.evaluate((e) => e.clientHeight)
  await row.getByRole('button', { name: 'Xem đủ tên đề' }).click()
  expect(await link.evaluate((e) => e.clientHeight)).toBeGreaterThan(height)
  await expect(page).toHaveURL(/problems$/)
})
test('F13 tỷ lệ AC chưa công bố không phủ nhận lượt giải và không nhầm với 0%', async ({ page }) => {
  const problems = [
    { ...problem, title: 'Một lượt đúng', solved: 'Đã giải' },
    { ...problem, id: 8, slug: 'none', title: 'Năm lượt sai', solved: 'Đã thử', rate: 0 },
    { ...problem, id: 9, slug: 'some', title: 'Ba lượt đúng', solved: 'Đã giải', rate: 60 },
  ]
  await account(page, 'student', { ...data, problems })
  await page.goto('/problems')
  const rows = page.locator('tbody tr')
  await expect(rows.filter({ hasText: 'Một lượt đúng' })).toContainText('Đã giải')
  await expect(rows.filter({ hasText: 'Một lượt đúng' })).toContainText('Chưa đủ dữ liệu')
  await expect(rows.filter({ hasText: 'Năm lượt sai' }).getByText('0%', { exact: true })).toBeVisible()
  await expect(rows.filter({ hasText: 'Ba lượt đúng' })).toContainText('60%')
})
for (const role of ['instructor', 'student']) {
  test('C10 C29 việc tiếp theo ' + role, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await account(page, role, data)
    await page.route('**/api/classes', (r) => r.fulfill({ json: [{ ...classroom, requestedCount: 1 }] }))
    await page.route('**/api/classes/21', (r) => r.fulfill({ json: { ...data, classroom } }))
    await page.route('**/api/classes/21/members?*', (r) =>
      r.fulfill({ json: { items: [], total: 1, page: 1, pageSize: 20 } }),
    )
    await page.goto(role === 'student' ? '/dashboard' : '/teacher/dashboard')
    await expect(page.locator('.class-card')).toBeVisible()
    if (role === 'instructor') {
      await page.getByRole('link', { name: /Xem yêu cầu chờ duyệt/ }).click()
      await expect(page.getByRole('button', { name: 'Chờ duyệt' })).toHaveAttribute('aria-pressed', 'true')
    } else {
      await expect(page.getByRole('link', { name: /Bài sắp đến hạn/ })).toHaveAttribute(
        'href',
        '/classes/21/assignments/12',
      )
    }
  })
}
test('C20 bài thực hành trên điện thoại', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await account(page, 'student', data)
  await page.route('**/api/classes/21', (r) => r.fulfill({ json: { ...data, classroom } }))
  await page.goto('/classes/21/assignments/12')
  const link = page.getByRole('link', { name: 'Làm bài' })
  await expect(link).toBeVisible()
  await link.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'nearest' }))
  expect(await page.locator('table').evaluate((e) => e.scrollWidth <= e.parentElement!.clientWidth)).toBe(
    true,
  )
})
test('C28 báo đang tải rồi tự cập nhật', async ({ page }) => {
  await account(page, 'student')
  let release!: () => void
  const pending = new Promise<void>((r) => (release = r))
  await page.route('**/api/data', async (r) => {
    await pending
    await r.fallback()
  })
  await page.goto('/dashboard')
  await expect(page.getByRole('status')).toContainText('Đang tải', { timeout: 1500 })
  release()
  await expect(page.getByText('Chào Minh An')).toBeVisible()
})

test('C11 hạn đã đóng và không giới hạn', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const closed = {
    ...data,
    classroom,
    offline: true,
    assignments: [{ ...assignment, due: Date.now() - 1000, end: 0, limit: 0, review: true }],
    problems: [
      { ...problem, title: 'Đề mẫu', statement: 'In số', tests: [], languages: ['py'], py: 'print(1)' },
    ],
  }
  await account(page, 'student', closed)
  await page.route('**/api/classes/21', (r) => r.fulfill({ json: closed }))
  await page.goto('/assignments/12/problems/7')
  await expect(page.locator('header')).toContainText(/Đã đóng.*Không giới hạn lượt nộp/)
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeDisabled()
})

test('C20 bảng điểm 250 sinh viên và bảng hạng trên màn hình hẹp', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 844 })
  await account(page, 'instructor', data)
  await page.route('**/api/classes/21', (r) => r.fulfill({ json: { ...data, classroom } }))
  const students = Array.from({ length: 250 }, (_, i) => ({
    assignmentId: 12,
    studentId: i + 1,
    code: 'SV' + i,
    name: 'Nguyễn Minh Anh ' + i,
    total: 0,
    items: [{ pid: 7, score: 0, submissionId: null, latestStatus: 'NONE' }],
  }))
  await page.route('**/api/classes/21/grades', (r) => r.fulfill({ json: students }))
  await page.route('**/api/classes/21/ranking', (r) =>
    r.fulfill({ json: { 12: students.map((s, i) => ({ name: s.name, rank: i + 1, values: [0, 0] })) } }),
  )
  for (const path of ['grades/12', 'leaderboard']) {
    await page.goto('/teacher/classes/21/' + path)
    await expect(page.locator('tbody tr')).toHaveCount(12)
    await page.getByLabel('Tìm kiếm').fill('Anh 249')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.locator('tbody')).toContainText('Anh 249')
    if (path === 'grades/12')
      expect(
        await page
          .locator('tbody tr')
          .evaluate(
            (row) =>
              row.children[1].getBoundingClientRect().top <
              row.children[row.children.length - 2].getBoundingClientRect().top,
          ),
      ).toBe(true)
    expect(await page.locator('table').evaluate((e) => e.scrollWidth <= e.parentElement!.clientWidth)).toBe(
      true,
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(384)
  }
})
test('C28 thử lại sau lỗi kết nối', async ({ page }) => {
  await account(page, 'student')
  await page.route('**/api/data', (r) => r.abort(), { times: 1 })
  await page.goto('/dashboard')
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('Chào Minh An')).toBeVisible()
})

test('C10 chỉ lớp có yêu cầu mới có lối duyệt', async ({ page }) => {
  const classes = [{ ...classroom, requestedCount: 0 }, { ...classroom, id: 22, name: 'Lớp hai', requestedCount: 1 }]
  await account(page, 'instructor', { ...data, classes })
  await page.route('**/api/classes', (r) => r.fulfill({ json: classes }))
  await page.route('**/api/classes/*/members?*', (r) =>
    r.fulfill({ json: { total: r.request().url().includes('/22/') ? 1 : 0, items: [] } }),
  )
  await page.goto('/teacher/dashboard')
  const link = page.getByRole('link', { name: /Xem yêu cầu chờ duyệt/ })
  await expect(link).toHaveCount(1)
  await expect(link).toHaveAttribute('href', '/teacher/classes/22/members?status=REQUESTED')
})

test('N04 focus khi chuyển menu mở sang desktop', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await account(page, 'student')
  await page.goto('/dashboard')
  await page.getByLabel('Mở menu').click()
  await expect(page.locator('aside :focus')).toHaveCount(1)
  await page.setViewportSize({ width: 900, height: 844 })
  await expect(page.getByLabel('Thu gọn thanh bên')).toBeFocused()
})
for (const role of ['student', 'instructor']) {
  test('N05–07 tìm theo mã và đọc kết quả bài nộp ' + role, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const job = {
      id: 901,
      name: 'Minh An',
      title: 'Đề tổng',
      verdict: 'WA',
      score: 3,
      language: 'py',
      created: Date.now(),
    }
    await account(page, role, { jobs: [job, { ...job, id: 9012, title: 'Bài khác' }] })
    await page.goto(role === 'student' ? '/submissions' : '/teacher/submissions')
    const row = page.locator('tbody tr').first()
    await expect(row).toBeVisible()
    await expect(row.locator('td').last()).toBeInViewport({ ratio: 1 })
    for (const filter of await page.getByRole('combobox').all())
      expect(await filter.evaluate((e) => e.clientWidth)).toBeGreaterThan(120)
    for (const q of ['#901', '901', 'Đề tổng']) {
      await page.getByLabel('Tìm kiếm').clear()
      await expect(page.locator('tbody tr')).toHaveCount(2)
      await page.getByLabel('Tìm kiếm').fill(q)
      await expect(page.locator('tbody tr')).toHaveCount(1)
      await expect(row.getByRole('link')).toHaveText('#901')
    }
  })
}
test('N08 N10 ẩn nút thừa và cột trang trí', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await account(page, 'student', { problems: [{ ...problem, title: 'i'.repeat(40) }] })
  await page.goto('/problems')
  const row = page.locator('tbody tr')
  await expect(row).toBeVisible()
  await expect(row.getByRole('button')).toHaveCount(0)
  await page.setViewportSize({ width: 1366, height: 768 })
  await expect(page.getByRole('columnheader')).toHaveCount(5)
  await expect(row.getByRole('cell')).toHaveCount(5)
})

test('N11 N12 tìm số theo đề khi không trùng mã bài nộp', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const job = {
    id: 901,
    name: 'Minh An',
    title: 'LC 1287',
    verdict: 'WA',
    score: 3,
    language: 'py',
    created: Date.now(),
  }
  await account(page, 'instructor', { jobs: [job, { ...job, id: 9012, title: 'LC 901' }] })
  await page.goto('/teacher/submissions')
  const input = page.getByLabel('Tìm kiếm')
  for (const q of ['1287', 'LC 1287', '901', '#901']) {
    await input.clear()
    await expect(page.locator('tbody tr')).toHaveCount(2)
    await input.fill(q)
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.locator('tbody a')).toHaveText('#901')
  }
  await input.fill('#1287')
  await expect(page.getByText('Không có kết quả phù hợp.')).toBeVisible()
  await expect(input).toHaveAttribute('placeholder', /Tên đề.*#mã/)
  await expect(page.getByLabel('Nguồn bài')).toBeVisible()
})
test('N13 N15 nhóm lớp và tên truy cập phân biệt từng đề', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await account(page, 'student', { problems: [problem, { ...problem, id: 8 }] })
  await page.goto('/problems')
  await page.getByLabel('Mở menu').click()
  const group = page.getByRole('group', { name: 'Lớp học' })
  await expect(group.getByRole('link')).toHaveCount(4)
  await page.keyboard.press('Escape')
  const first = page.getByRole('button', { name: 'Xem đủ tên đề #7' })
  const second = page.getByRole('button', { name: 'Xem đủ tên đề #8' })
  await second.press('Enter')
  await expect(first).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('button', { name: 'Thu gọn #8' })).toHaveAttribute('aria-expanded', 'true')
  await expect(page).toHaveURL(/problems$/)
})

for (const role of ['instructor', 'student'])
  test('N16 lọc theo bài trùng tên ở hai lớp ' + role, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const classes = [classroom, { ...classroom, id: 22, name: 'Giải thuật' }]
    const assignments = [
      { id: 31, title: 'Tuần 1', classId: 21 },
      { id: 32, title: 'Tuần 1', classId: 22 },
      { id: 33, title: 'Luyện tập', classId: 21 },
    ]
    const jobs = [31, 32, 33, null].map((aid, i) => ({
      aid,
      id: i + 901,
      title: 'Đề A',
      name: 'Minh An',
      created: Date.now(),
      score: 1,
      language: 'py',
      verdict: 'AC',
    }))
    await account(page, role, { classes, assignments, jobs })
    await page.goto(role === 'student' ? '/submissions' : '/teacher/submissions')
    const select = page.getByLabel('Nguồn bài')
    await expect(select.locator('option')).toHaveCount(5)
    for (const [key, label, id] of [
      ['31', 'Lập trình · Tuần 1', '901'],
      ['32', 'Giải thuật · Tuần 1', '902'],
      ['33', 'Lập trình · Luyện tập', '903'],
      ['practice', 'Luyện tập', '904'],
    ]) {
      await expect(select.locator('option[value="' + key + '"]')).toContainText(label)
      await select.selectOption(key)
      await expect(page.locator('tbody a')).toHaveText(['#' + id])
    }
    await page.reload()
    await expect(page.locator('tbody a')).toHaveText(['#904'])
  })

for (const role of ['instructor', 'student'])
  for (const issue of ['N18', 'N19', 'N20', 'N22'])
    test(issue + ' nguồn bài ' + role, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const classes = ['A', 'B'].map((group, i) => ({
        ...classroom,
        id: 21 + i,
        name: 'Lập trình và cấu trúc dữ liệu học kỳ một · Nhóm ' + group,
      }))
      const assignments = classes.map((c, i) => ({ id: 31 + i, title: 'Tuần 1', classId: c.id }))
      const jobs = assignments.map((a, i) => ({
        aid: a.id,
        id: i ? 9012 : 901,
        title: i ? 'LC 901' : 'Đề A',
        name: 'Minh An',
        created: Date.now(),
        score: 1,
        language: 'py',
        verdict: 'AC',
      }))
      await account(page, role, { classes, assignments, jobs })
      const url = role === 'student' ? '/submissions' : '/teacher/submissions'
      await page.goto(url + (issue === 'N19' ? '?' + new URLSearchParams({ 'Nguồn bài': 'Tuần 1' }) : ''))
      const source = page.getByLabel('Nguồn bài')
      const rows = page.locator('tbody a')
      await expect(source.locator('option')).toHaveCount(3)
      if (issue === 'N22') {
        const search = page.getByRole('searchbox')
        await source.selectOption('32')
        await search.pressSequentially('ZZZnotfound')
        await page.getByRole('button', { name: 'Xóa bộ lọc' }).click()
        await expect(rows).toHaveCount(2)
        await page.goBack()
        await expect(search).toHaveValue('ZZZnotfound', { timeout: 2000 })
        await expect(source).toHaveValue('32')
        await expect(rows).toHaveCount(0)
        await page.reload()
        await expect(search).toHaveValue('ZZZnotfound')
        await expect(rows).toHaveCount(0)
        await page.goForward()
        await expect(search).toHaveValue('')
        await expect(source).toHaveValue('')
        await expect(rows).toHaveCount(2)
      } else if (issue === 'N19') {
        await expect(source).toHaveValue('')
        await expect(rows).toHaveCount(2, { timeout: 2000 })
        await source.selectOption('32')
        await page.reload()
        await expect(source).toHaveValue('32')
        await expect(rows).toHaveText('#9012')
      } else if (issue === 'N20') {
        for (const key of ['31', '32']) {
          await source.selectOption(key)
          await expect(source.locator('option:checked')).toHaveText(new RegExp('^#' + key + ' '), { timeout: 2000 })
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        }
      } else {
        await source.selectOption('32')
        const search = page.getByRole('searchbox')
        await search.fill('#901')
        await expect(rows).toHaveCount(0)
        await search.fill('901')
        await expect(rows).toHaveText('#9012', { timeout: 2000 })
        await source.selectOption('')
        await expect(rows).toHaveText('#901')
      }
    })

for (const role of ['instructor', 'student'])
  test('N08 chỉ mở rộng khi bị cắt ' + role, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await account(page, role, { problems: [problem] })
    await page.goto(role === 'student' ? '/problems' : '/teacher/problems')
    const title = page.locator('.problemGrid td:nth-child(2) a').first()
    const expand = page.getByRole('button', { name: 'Xem đủ tên đề #7' })
    await expand.press('Enter')
    await expect(page.getByRole('button', { name: 'Thu gọn #7' })).toBeVisible()
    for (const width of [900, 768, 1366]) {
      await page.setViewportSize({ width, height: 768 })
      await expect(title).toBeVisible()
      await expect(page.locator('.expandTitle')).toHaveCount(0, { timeout: 2000 })
      expect(await title.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(expand).toBeVisible()
    expect(await title.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  })
