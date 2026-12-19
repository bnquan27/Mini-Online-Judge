import { test, expect, type Page } from '@playwright/test'
const origin = process.env.ORIGIN || 'http://localhost:3010'
async function open(page: Page, role = 'student') {
  const response = await page.request.post('/api/auth/login', {
    headers: { origin },
    data: { email: role + '@demo.vn', password: process.env.DEMO_PASSWORD || 'MiniJudge@123' },
  })
  await expect(response).toBeOK()
  if (role === 'teacher') return page.goto('/teacher/problems/new')
  const { problems } = await (await page.request.get('/api/data')).json()
  await page.goto('/problems/' + problems.find((p: { slug: string }) => p.slug === 'two-sum').id)
}
test('P1 · hết dung lượng vẫn thấy cảnh báo và sao chép được trên điện thoại', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await page.getByRole('button', { name: 'Mã nguồn' }).click()
  await page.locator('.view-lines').first().click()
  await page.evaluate(() => {
    for (let n = 1024 * 1024; n >= 1; n = Math.floor(n / 2)) {
      try {
        while (true) localStorage.setItem('quota' + localStorage.length, 'x'.repeat(n))
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'QuotaExceededError')) throw e
      }
    }
  })
  const code = 'int value = 123;'.repeat(30)
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(code)
  const alert = page.getByRole('alert').filter({ hasText: 'Lưu thất bại' })
  await expect(alert).toBeInViewport()
  await alert.getByRole('button', { name: 'Sao chép mã' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code)
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('quota')) localStorage.removeItem(key)
  })
  await page.locator('.view-lines').first().click()
  await page.keyboard.insertText('x')
  await expect(alert).toHaveCount(0)
})
test('P1 · Escape rồi Tab rời Monaco, Tab bình thường vẫn thụt dòng', async ({ page }) => {
  await open(page)
  const editor = page.locator('.monaco-editor').first()
  await editor.click()
  await page.keyboard.press('Control+Home')
  const line = page.locator('.view-line').first()
  const before = await line.innerText()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  expect(await editor.evaluate((el) => el.contains(document.activeElement))).toBe(false)
  expect(await line.innerText()).toBe(before)
  await editor.click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Tab')
  await expect.poll(async () => (await line.innerText()).length).toBe(before.length + 4)
})
test('P1 · sửa mẫu, chạy tùy chỉnh và khôi phục đối chiếu', async ({ page }) => {
  await open(page)
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await page.locator('.view-lines').first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('class Solution:\n    def twoSum(self, nums, target): return [0,1]')
  const input = page.getByRole('textbox', { name: 'Input', exact: true })
  const initial = await input.inputValue()
  await input.fill('[3,3]\n6')
  await expect(page.getByRole('button', { name: 'Mẫu 1 đã sửa' })).toBeVisible()
  await expect(page.getByText(/Không so đáp án/)).toBeVisible()
  await page.getByRole('button', { name: 'Chạy thử' }).click()
  await expect(page.getByText('Đã chạy xong')).toBeVisible({ timeout: 20000 })
  await expect(page.getByText(/Không so đáp án/)).toBeVisible()
  await page.getByRole('button', { name: 'Test case' }).click()
  await page.getByRole('button', { name: 'Khôi phục mẫu', exact: true }).click()
  await expect(input).toHaveValue(initial)
  await expect(page.getByText('Output mong đợi')).toBeVisible()
  await expect(page.getByText(/Không so đáp án/)).toHaveCount(0)
})
test('P2 · kiểm thử và kết quả có tên và trạng thái riêng trên mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  const group = page.getByRole('button', { name: 'Kiểm thử' })
  await group.click({ timeout: 2000 })
  await expect(group).toHaveAttribute('aria-pressed', 'true')
  const result = page.getByRole('button', { name: 'Kết quả', exact: true })
  await result.click()
  await expect(result).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Test case' })).toHaveAttribute('aria-pressed', 'false')
})
test('P2 · đề mới so đúng thứ tự, chọn mẫu Two Sum chủ động', async ({ page }) => {
  await open(page, 'teacher')
  await page.getByLabel('Cách chấm').selectOption('solution')
  const unordered = page.getByLabel('Bỏ qua thứ tự kết quả')
  await expect(unordered).not.toBeChecked({ timeout: 1500 })
  await expect(page.getByLabel('Tên phương thức')).not.toHaveValue('twoSum')
  await expect(page.locator('article')).toContainText('đúng thứ tự')
  await page.getByRole('button', { name: 'Dùng mẫu Two Sum' }).click()
  await expect(page.getByLabel('Tên phương thức')).toHaveValue('twoSum')
  await expect(unordered).toBeChecked()
  await expect(page.locator('article')).toContainText('bất kỳ thứ tự')
  await unordered.uncheck()
  await expect(page.locator('article')).toContainText('đúng thứ tự')
})
