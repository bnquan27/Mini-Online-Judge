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
