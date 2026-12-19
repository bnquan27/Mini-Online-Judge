import { test, expect, type BrowserContext } from '@playwright/test'
let state: Awaited<ReturnType<BrowserContext['storageState']>>
test.beforeAll(async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL })
  await page.goto('/login')
  await page.getByLabel('Email').fill('student@demo.vn')
  await page.locator('[name=password]').fill(process.env.DEMO_PASSWORD || 'MiniJudge@123')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  state = await page.context().storageState()
  await page.close()
})
test.beforeEach(async ({ context }) => {
  await context.addCookies(state.cookies)
})
test('UX · Ô tìm kiếm nằm cùng hàng với biểu tượng', async ({ page }) => {
  await page.goto('/problems')
  const field = page.getByRole('searchbox')
  await expect(field).toBeVisible()
  const offset = await field.evaluate((el) => {
    const icon = el.parentElement!.querySelector('svg')!.getBoundingClientRect(),
      box = el.getBoundingClientRect()
    return Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2)
  })
  expect(offset).toBeLessThan(3)
  await field.fill('tổng hai số')
  await expect(page.getByRole('row').filter({ hasText: 'Tổng hai số' })).toHaveCount(1)
  await expect(page.getByText(/Dãy con có tổng/)).toHaveCount(0)
})
test('PROBLEM-01 · Điện thoại hiển thị tên và độ khó không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/problems')
  const row = page.getByRole('row').filter({ hasText: 'Tổng hai số' })
  await expect(row.getByText('Dễ')).toBeInViewport({ ratio: 1, timeout: 2000 })
  await row.getByRole('link').click()
  await expect(page).toHaveURL(/problems\/1$/)
})
test('EDITOR-01 · Mỗi tab trên điện thoại chỉ xuất hiện một lần', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/problems/1')
  await expect(page.getByRole('button', { name: 'Đề bài', exact: true })).toHaveCount(1, {
    timeout: 3000,
  })
  await page.getByRole('button', { name: 'Lịch sử' }).click()
  await page.getByRole('button', { name: 'Mã nguồn' }).click()
  await expect(page.locator('.monaco-editor').first()).toBeInViewport()
  await expect(page.getByRole('button', { name: /Nộp bài/ })).toBeInViewport({ ratio: 1 })
})
