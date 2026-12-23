import { test, expect, type Page } from '@playwright/test'
import { initialAssignment, initialProblem } from '../src/shared/model'

async function session(page: Page, role: string, practiceAllowed?: boolean, clock = Date.now) {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 8, role, status: 'ACTIVE', name: 'An' } }))
  const now = Date.now()
  let granted = practiceAllowed
  const problems = [{ ...initialProblem, id: 1, ownerId: 7, status: 'PUBLIC', practiceAllowed, title: 'Tổng' }]
  const assignments = [12, 13, 14, 15, 16].map((id) => ({
    ...initialAssignment, id, classId: 1, title: 'Bài ' + id, status: 'ASSIGNED',
    items: [{ pid: id === 13 ? 2 : 1, max: 10 }],
    open: id === 14 ? now + 60000 : now - 120000,
    due: id >= 15 ? now - 60000 : now + 60000,
    end: 0, review: id === 16,
  }))
  await page.route('**/api/data', (r) => r.fulfill({
    json: { problems: problems.map((p) => ({ ...p, practiceAllowed: granted })), assignments, jobs: [], attemptsUsed: {}, classes: [], ranks: {}, users: [], now: clock(), offline: true },
  }))
  return () => { granted = false }
}

for (const [role, label] of [['student', 'Sinh viên'], ['instructor', 'Giảng viên']]) {
  test('F20 vai trò cạnh avatar ' + role, async ({ page }) => {
    await session(page, role)
    await page.goto(role === 'student' ? '/submissions' : '/teacher/submissions')
    const profile = page.locator('header .identity')
    for (const width of [320, 390, 768, 900, 1366]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(profile.getByText(label, { exact: true })).toBeInViewport({ ratio: 1 })
      await expect(profile.locator('i')).toBeInViewport({ ratio: 1 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  })
}
for (const allowed of [false, undefined]) {
  test('F21 không dùng PUBLIC thay quyền luyện tập ' + allowed, async ({ page }) => {
    await session(page, 'student', allowed)
    await page.goto('/problems/1')
    await expect(page.getByText(/chưa được cấp quyền/)).toBeVisible()
    await expect(page.locator('.monaco-editor')).toHaveCount(0)
    await page.goto('/assignments/12/problems/1')
    await expect(page.locator('.monaco-editor').first()).toBeVisible()
  })
}
test('F21 có quyền luyện tập vẫn phải đúng bài giao, giờ và chính sách xem lại', async ({ page }) => {
  await session(page, 'student', true)
  for (const id of [13, 14, 15, 99]) {
    await page.goto('/assignments/' + id + '/problems/1')
    await expect(page.getByText(/chưa được cấp quyền/)).toBeVisible()
  }
  await page.goto('/assignments/16/problems/1')
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeDisabled()
})

test('F21 thu hồi quyền khi quay lại cửa sổ', async ({ page }) => {
  const revoke = await session(page, 'student', true)
  await page.goto('/problems/1')
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  revoke()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByText(/chưa được cấp quyền/)).toBeVisible()
  await expect(page.locator('.monaco-editor')).toHaveCount(0)
})
test('F21 ngừng hiển thị khi hết giờ và không cho xem lại', async ({ page }) => {
  await page.clock.install()
  let serverNow = Date.now()
  await session(page, 'student', true, () => serverNow)
  await page.goto('/assignments/12/problems/1')
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  serverNow += 61000
  await page.clock.fastForward(59000)
  await page.clock.fastForward(2000)
  await expect(page.getByText(/chưa được cấp quyền/)).toBeVisible()
})
