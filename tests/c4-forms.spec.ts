import { expect, test } from '@playwright/test'
import { initialProblem } from '../src/shared/model'

test.beforeEach(async ({ page }) => {
  const user = { id: 1, name: 'Giảng viên', role: 'instructor', status: 'ACTIVE' }
  const classroom = { id: 1, name: 'Lập trình', code: 'LT', status: 'ACTIVE' }
  const problems = Array.from({ length: 303 }, (_, i) => ({
    ...initialProblem,
    id: i + 1,
    title: 'LC ' + (1874 + i) + ' ' + 'x'.repeat(60),
    ownerId: user.id,
    status: 'PUBLIC',
    tests: [1, 2].map((weight) => ({ weight, input: '3', expected: '6', sample: weight === 1 })),
  }))
  const data = { classroom, classes: [classroom], problems, assignments: [], users: [], jobs: [], ranks: [] }
  await page.route('**/api/me', (route) => route.fulfill({ json: user }))
  await page.route('**/api/data', (route) => route.fulfill({ json: data }))
  await page.route('**/api/classes/1', (route) => route.fulfill({ json: data }))
})

test('C04 saves the title without changing visibility', async ({ page }) => {
  await page.route('**/api/problems', (route) => route.fulfill({ json: { id: 1 } }))
  await page.goto('/teacher/problems/1/edit')
  await page.getByLabel('Tên đề').fill('Tên mới')
  let saves = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/problems')) saves++
  })
  const dialogs: string[] = []
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message())
    await dialog.dismiss()
  })
  await page.getByRole('button', { name: 'Xuất bản riêng tư' }).click()
  expect(dialogs).toHaveLength(1)
  expect(saves).toBe(0)
  const request = page.waitForRequest('**/api/problems')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  expect((await request).postDataJSON()).toMatchObject({ title: 'Tên mới', status: 'PUBLIC' })
  expect(dialogs).toHaveLength(1)
})

test('C12 switches to Java and preserves code', async ({ page }) => {
  await page.goto('/teacher/problems/1/edit')
  const picker = page.locator('#s3 select')
  await picker.selectOption('java')
  await page.getByLabel(/Mã mẫu Java /).fill('class Main {}')
  await picker.selectOption('cpp')
  await expect(picker.locator('[value="java"]')).toContainText('đã nhập')
  await picker.selectOption('java')
  await expect(page.locator('#s3 textarea')).toHaveValue('class Main {}')
})

test('C23 groups each test with its delete control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/teacher/problems/1/edit')
  const second = page.getByRole('group', { name: 'Test 2' })
  await second.getByRole('button', { name: 'Xóa test' }).click()
  await expect(page.getByLabel('Trọng số', { exact: true })).toHaveValue('1')
})

for (const width of [384, 390]) {
  test('C18 paginates and keeps selections at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/teacher/classes/1/assignments/new')
    const filter = page.getByPlaceholder('Tìm đề đã xuất bản')
    await expect(filter).toBeVisible()
    await expect(page.locator('.problemChoices button')).toHaveCount(10)
    await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
    await expect(page.locator('.problemChoices button').first()).toContainText('LC 1884')
    await filter.fill('2176')
    await page.getByRole('button', { name: /LC 2176/ }).click()
    await filter.fill('1874')
    await expect(page.locator('b.grow')).toContainText('LC 2176')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
