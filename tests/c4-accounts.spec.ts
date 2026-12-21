import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, locale: 'en-US' })

async function teacher(page: Page, populated = false) {
  const classroom = {
    id: 21,
    code: 'CPP',
    name: 'Nhập môn',
    status: 'ACTIVE',
    instructorName: 'An',
    memberCount: Number(populated),
  }
  const items = populated
    ? [{ studentId: 8, code: 'SV08', name: 'Bình', email: 'binh@example.org', status: 'ACTIVE' }]
    : []
  const data = { jobs: [], assignments: [], problems: [], ranks: {}, users: [] }
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 7, role: 'instructor', name: 'An', status: 'ACTIVE', email: 'an@example.org' } }),
  )
  await page.route('**/api/data', (r) =>
    r.fulfill({ json: { ...data, classes: [classroom], now: Date.now() } }),
  )
  await page.route('**/api/classes/21', (r) => r.fulfill({ json: { ...data, classroom } }))
  await page.route('**/api/classes/21/members?*', (r) =>
    r.fulfill({ json: { total: items.length, pageSize: 20, page: 1, items } }),
  )
}

test('C08 C09 · login describes the minimum and focuses an invalid password', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ status: 401, json: { error: 'Chưa đăng nhập' } }))
  await page.goto('/login')
  const password = page.locator('[name=password]')
  await page.getByLabel('Email').fill('an@example.org')
  await password.fill('1234567')
  await password.press('Enter')
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  await expect(password).toBeFocused()
  await expect(password).toHaveAccessibleDescription(/ít nhất 8 ký tự/i)
  await password.fill('12345678')
  await expect(password).toHaveAccessibleDescription(/tối thiểu 8 ký tự/i)
})

test('C13 · profile shows the role once', async ({ page }) => {
  await teacher(page)
  await page.goto('/profile')
  const account = page.getByLabel('Thông tin tài khoản')
  await expect(account.getByText(/Giảng viên/)).toHaveCount(1)
})

test('C21 C22 · empty class, filtered list and Excel picker', async ({ page }) => {
  await teacher(page)
  await page.goto('/teacher/classes/21/members')
  await expect(page.getByText(/Lớp chưa có sinh viên/)).toBeVisible()
  await page.getByLabel('Tìm thành viên').fill('xyz')
  await expect(page.getByText('Không có sinh viên phù hợp.')).toBeVisible()
  await page.getByRole('button', { name: 'Mời từ Excel' }).click()
  await expect(page.getByText('Chọn tệp', { exact: true })).toBeVisible()
  await expect(page.getByText('Gửi 0 lời mời')).toHaveCount(0)
})

test('C19 · Escape returns focus to the invitation button', async ({ page }) => {
  await teacher(page)
  await page.goto('/teacher/classes/21/members')
  const trigger = page.getByRole('button', { name: 'Mời sinh viên' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('C20 · member action fits without horizontal scrolling', async ({ page }) => {
  await teacher(page, true)
  await page.goto('/teacher/classes/21/members')
  await expect(page.locator('tbody tr').filter({ hasText: 'SV08' }).getByRole('button')).toBeInViewport({
    ratio: 1,
  })
})

test('C16 viền trường đạt 3:1 ở hai giao diện', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ status: 401, json: { error: 'Chưa đăng nhập' } }))
  await page.goto('/register')
  for (const dark of [false, true]) {
    if (dark) await page.getByLabel('Đổi giao diện').click()
    await expect
      .poll(() =>
        page
          .locator('.field')
          .first()
          .evaluate((el) => {
            const style = getComputedStyle(el)
            function light(rgb: string) {
              const [r, g, b] = rgb
                .match(/\d+/g)!
                .map((s) => Number(s) / 255)
                .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
              return r * 0.2126 + g * 0.7152 + b * 0.0722
            }
            const a = light(style.borderTopColor),
              b = light(style.backgroundColor)
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
          }),
      )
      .toBeGreaterThanOrEqual(3)
    await expect(page.locator('html')).toHaveClass(dark ? /dark/ : /^$/)
  }
})
