import { expect, test, type Page } from '@playwright/test'

async function account(page: Page, role: string) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ json: { id: 7, name: 'Nguyễn Minh', role, status: 'ACTIVE', code: 'T007' } }),
  )
  await page.route('**/api/data', (route) =>
    route.fulfill({
      json: {
        classes: [],
        now: Date.now(),
        offline: false,
        users: [],
        jobs: [],
        assignments: [],
        ranks: {},
        problems: [],
      },
    }),
  )
}
for (const width of [1366, 768]) {
  test('B5 · lớp trống của sinh viên ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 })
    await account(page, 'student')
    await page.goto('/dashboard')
    await expect(page.getByRole('main').getByRole('link', { name: 'Tìm lớp' })).toHaveAttribute(
      'href',
      '/classes/discover',
    )
    await expect(page.getByRole('link', { name: 'Luyện tập ngay' })).toHaveAttribute(
      'href',
      '/problems',
    )
    await expect(page.getByRole('link', { name: 'Tạo lớp' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
  })
}
test('B5 · giảng viên chỉ tạo lớp cho mình', async ({ page }) => {
  await account(page, 'instructor')
  await page.goto('/teacher/students')
  await expect(page).toHaveURL(/\/teacher\/classes$/)
  await page.getByRole('link', { name: 'Tạo lớp', exact: true }).click()
  await expect(page.getByText('Nguyễn Minh (Bạn)')).toBeVisible()
  await page.getByLabel('Tên lớp').fill('Cấu trúc dữ liệu')
  let body
  await page.route('**/api/classes', (route) => {
    body = route.request().postDataJSON()
    return route.fulfill({ status: 409, json: { message: 'Mã lớp đã tồn tại', field: 'code' } })
  })
  await page.getByRole('button', { name: 'Tạo lớp' }).click()
  await expect(page.getByRole('alert')).toContainText('Mã lớp đã tồn tại')
  expect(body).toEqual({
    name: 'Cấu trúc dữ liệu',
    description: '',
    semester: null,
    visibility: 'DISCOVERABLE',
  })
})

test('B5 · đổi lớp không để lộ dữ liệu lớp khác', async ({ page }) => {
  await account(page, 'student')
  await page.route('**/api/classes/9', (r) =>
    r.fulfill({
      json: {
        classroom: { id: 9, name: 'Lớp riêng 9', code: 'CS9', status: 'ACTIVE' },
        assignments: [],
        jobs: [],
        problems: [],
        ranks: {},
      },
    }),
  )
  await page.route('**/api/classes/10', (r) =>
    r.fulfill({ status: 403, json: { message: 'Không có quyền' } }),
  )
  await page.goto('/classes/9')
  await expect(page.getByRole('heading', { name: 'Lớp riêng 9' })).toBeVisible()
  await page.evaluate(() => {
    history.pushState({}, '', '/classes/10')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.getByText('Lớp riêng 9')).toHaveCount(0)
  await expect(page.getByText('Không có quyền')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Thành viên' })).toHaveCount(0)
})
test('B3 · tải lại quan hệ khi xin và mời đồng thời', async ({ page }) => {
  await account(page, 'student')
  let invited = false
  await page.route('**/api/classes/search?*', (r) =>
    r.fulfill({
      json: {
        items: [
          {
            id: 3,
            code: 'CPP',
            name: 'Lập trình',
            instructorName: 'GV',
            status: 'ACTIVE',
            membershipStatus: invited ? 'INVITED' : null,
          },
        ],
        page: 1,
        total: 1,
        pageSize: 20,
      },
    }),
  )
  await page.route('**/api/classes/3/join', (r) => {
    invited = true
    return r.fulfill({ status: 409, json: { message: 'Đã có lời mời' } })
  })
  await page.goto('/classes/discover')
  await page.getByRole('button', { name: 'Xin vào lớp' }).click()
  await expect(page.getByRole('link', { name: 'Xem lời mời' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xin vào lớp' })).toHaveCount(0)
})

test('B8 · hai giảng viên và một sinh viên tham gia hai lớp qua ba phiên thật', async ({
  page,
  browser,
  baseURL,
}) => {
  const student = await browser.newPage({ baseURL, viewport: { width: 768, height: 900 } })
  const other = await browser.newPage({ baseURL })
  const tag = crypto.randomUUID().slice(0, 8)
  const name = 'Đại số ' + tag
  const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
  try {
    await page.setViewportSize({ width: 1366, height: 768 })
    for (const [p, role] of [
      [page, 'instructor'],
      [student, 'student'],
      [other, 'instructor'],
    ] as const) {
      const response = await p.request.post('/api/auth/register', {
        headers: { Origin: new URL(baseURL!).origin },
        data: {
          name: role + ' ' + tag,
          role,
          email: (p === other ? 'other' : role) + tag + '@example.org',
          password: 'Password1!',
          ...(role === 'student' ? { code: tag } : {}),
        },
      })
      await expect(response).toBeOK()
    }
    await page.goto('/teacher/classes/new')
    await page.getByLabel('Tên lớp').fill(name)
    await button(page, 'Tạo lớp').click()
    await expect(page.getByRole('heading', { name })).toBeVisible()
    const url = new URL(page.url()).pathname.replace('/teacher', '')
    await expect((await student.request.get('/api' + url)).status()).toBe(403)
    await expect((await other.request.get('/api' + url)).status()).toBe(403)
    await other.goto('/teacher/classes/new')
    await other.getByLabel('Tên lớp').fill('Giải tích ' + tag)
    await button(other, 'Tạo lớp').click()
    await other.getByRole('link', { name: 'Quản lý thành viên' }).click()
    await button(other, 'Mời sinh viên').click()
    await other.getByLabel('MSSV hoặc email').fill(tag)
    await button(other, 'Gửi lời mời').click()
    await expect(button(other, 'Gửi lời mời')).toHaveCount(0)
    await student.goto('/notifications')
    await student.getByRole('link', { name: 'Xem lời mời còn hiệu lực' }).click()
    await button(student, 'Chấp nhận').click()
    await expect(student).toHaveURL(/\/classes\/\d+$/)
    await expect(student.getByRole('heading', { name: 'Giải tích ' + tag })).toBeVisible()
    await expect(button(student, 'Chấp nhận')).toHaveCount(0)
    await student.goto('/classes/discover')
    await student.getByLabel('Tìm lớp').fill(name)
    await button(student, 'Tìm kiếm').click()
    await student
      .locator('section')
      .filter({ hasText: name })
      .getByRole('button', { name: 'Xin vào lớp' })
      .click()
    await expect(button(student, 'Hủy yêu cầu')).toBeVisible()
    await page.getByRole('link', { name: 'Quản lý thành viên' }).click()
    await button(page, 'Chờ duyệt').click()
    await button(page, 'Duyệt').click()
    await button(page, 'Xác nhận').click()
    await expect(page.getByText(/Duyệt thành công/)).toBeVisible()
    await student.goto('/classes')
    await student.getByRole('link', { name: /Giải tích/ }).click()
    await expect(student.getByRole('heading', { name: 'Giải tích ' + tag })).toBeVisible()
    await student.goto(url)
    await expect(student.getByText('Giải tích ' + tag)).toHaveCount(0)
    await expect(student.getByRole('heading', { name })).toBeVisible()
    await button(student, 'Rời lớp').click()
    await button(student, 'Xác nhận').click()
    await expect(student).toHaveURL(/\/classes$/)
    await expect((await student.request.get('/api' + url)).status()).toBe(403)
  } finally {
    await Promise.all([student.close(), other.close()])
  }
})

test('Cài đặt lớp · lưu, lưu lại và hủy đều về đúng trang lớp', async ({ page, baseURL }) => {
  const tag = crypto.randomUUID().slice(0, 8)
  const response = await page.request.post('/api/auth/register', {
    headers: { Origin: new URL(baseURL!).origin },
    data: {
      name: 'QA ' + tag,
      role: 'instructor',
      email: tag + '@example.org',
      password: crypto.randomUUID(),
    },
  })
  expect(response.ok()).toBeTruthy()
  const name = 'QA Preview Class ' + tag
  await page.goto('/teacher/classes/new')
  await page.getByLabel('Tên lớp').fill(name)
  await page.getByRole('button', { name: 'Tạo lớp', exact: true }).click()
  const heading = page.getByRole('heading', { name, exact: true })
  await expect(heading).toBeVisible()
  await expect(page).toHaveURL(/\/teacher\/classes\/\d+$/)
  const overview = page.url()
  await page.getByRole('link', { name: 'Cài đặt', exact: true }).click()
  const semester = page.getByLabel('Học kỳ')
  await semester.fill('QA')
  for (const action of ['Lưu thay đổi', 'Lưu thay đổi', 'Hủy']) {
    if (action === 'Hủy') {
      await semester.fill('Không lưu')
      await page.getByRole('link', { name: action, exact: true }).click()
    } else {
      await page.getByRole('button', { name: action, exact: true }).click()
    }
    await expect(page).toHaveURL(overview)
    await expect(heading).toBeVisible()
    await page.goto(overview + '/settings')
    await expect(semester).toHaveValue('QA')
  }
})
