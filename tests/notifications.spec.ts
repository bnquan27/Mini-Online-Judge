import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, role: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(role === 'teacher' ? 'anhnm@email.com' : 'huytg@email.com')
  await page.locator('[name=password]').fill(process.env.DEMO_PASSWORD || 'MiniJudge@123')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  const bell = page.locator('.noticeBell')
  await expect(bell).toBeVisible()
  return bell
}

test('Giảng viên gửi trong lớp, sinh viên đọc bằng chuông', async ({ page, browser, baseURL }) => {
  const title = 'Lịch ôn tập ' + randomUUID()
  const bell = await login(page, 'student')
  const response = await page.request.get('/api/notifications')
  await expect(response).toBeOK()
  const { unread } = await response.json()
  expect(unread).toEqual(expect.any(Number))
  async function expectCount(count: number) {
    await expect(bell).toHaveAccessibleName(count ? `Thông báo, ${count} chưa đọc` : 'Thông báo')
    await expect(bell).toHaveText(count > 99 ? '99+' : count ? String(count) : '')
  }
  await expectCount(unread)

  const teacher = await browser.newPage({ baseURL })
  try {
    const teacherBell = await login(teacher, 'teacher')
    await expect(teacher.locator('aside').getByText('Thông báo')).toHaveCount(0)
    await teacher.goto('/teacher/classes/1')
    await teacher.getByRole('link', { name: 'Thông báo', exact: true }).click()
    await teacher.getByRole('button', { name: 'Tạo thông báo' }).click()
    await teacher.getByLabel('Tiêu đề', { exact: true }).fill(title)
    await teacher.getByLabel('Nội dung', { exact: true }).fill('Ôn tập vòng lặp')
    await teacher.getByRole('button', { name: 'Gửi thông báo' }).click()
    await expect(teacher.getByRole('heading', { name: title })).toBeVisible()
    await expect(teacher.getByText(/Đã gửi đến/)).toHaveCount(0)
    await teacherBell.click()
    await expect(teacher.locator('#inbox')).toContainText(title)
    await teacher.keyboard.press('Escape')
    await teacher.getByRole('button', { name: 'Đăng xuất' }).click()
    await teacher.waitForURL('**/login')
  } finally {
    await teacher.close()
  }

  await page.reload()
  await expectCount(unread + 1)
  await bell.click()
  const item = page.locator('#inbox article').filter({ hasText: title })
  await expect(item).toHaveClass(/unreadNotice/)
  await item.getByRole('button').click()
  await expect(item).not.toHaveClass(/unreadNotice/)
  await expectCount(unread)
  await page.getByRole('link', { name: 'Xem tất cả thông báo' }).click()
  await page.reload()
  const card = page.locator('section.panel').filter({ hasText: title })
  await expect(card).toContainText('Ôn tập vòng lặp')
  await expect(card.getByText('Đã đọc', { exact: true })).toBeVisible()
  await expectCount(unread)
})

test('Rút gọn thông báo theo số từ, giữ nguyên nội dung khi mở rộng', async ({ page }) => {
  const suffix = randomUUID()
  const title = (n: number) => `Tin ${n} ${suffix}`
  const words = Array.from({ length: 201 }, (_, i) => 'từ' + (i + 1))
  const body = (n: number) => words.slice(0, n).join(' ').replace('từ3 ', 'từ3\n  ')
  for (const role of ['teacher', 'student']) {
    const bell = await login(page, role)
    if (role === 'teacher') {
      await page.goto('/teacher/classes/1/notifications')
      for (const n of [100, 101, 200, 201]) {
        await page.getByRole('button', { name: 'Tạo thông báo' }).click()
        await page.getByLabel('Tiêu đề', { exact: true }).fill(title(n))
        await page.getByLabel('Nội dung', { exact: true }).fill(body(n))
        await page.getByRole('button', { name: 'Gửi thông báo' }).click()
        await expect(page.getByRole('heading', { name: title(n) })).toBeVisible()
        await expect(page.getByText(/Đã gửi đến/)).toHaveCount(0)
      }
    }
    await bell.click()
    const item = (n: number) => page.locator('#inbox article').filter({ hasText: title(n) })
    for (const n of [100, 101, 200, 201]) {
      await expect(item(n).locator('span')).toHaveText(/từ100(\.\.\.)?$/)
      expect((await item(n).locator('span').innerText()).endsWith('...')).toBe(n > 100)
    }
    await item(201).getByRole('link', { name: 'Xem trong lớp' }).click()
    await expect(page.locator('#inbox')).toBeHidden()
    const card = (n: number) => page.locator('section.panel').filter({ hasText: title(n) })
    await expect(card(200).getByText('Xem thêm')).toHaveCount(0)
    await expect(card(201).locator('p').first()).toHaveText(/từ200\.\.\.$/)
    await card(201).getByRole('button', { name: 'Xem thêm' }).click()
    expect((await card(201).locator('p').first().textContent())?.endsWith(body(201))).toBe(true)
    await card(201).getByRole('button', { name: 'Thu gọn' }).click()
    await expect(card(201)).not.toContainText('từ201')
    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await page.waitForURL('**/login')
  }
})
