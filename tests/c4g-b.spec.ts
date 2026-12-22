import { expect, test, type Page } from '@playwright/test'
import { initialProblem } from '../src/shared/model'
import { readFile } from 'node:fs/promises'

const pair = (name = '01', input = '2 3', output = '5') =>
  [input, output].map((value, i) => ({
    name: name + (i ? '.out' : '.in'),
    mimeType: 'text/plain',
    buffer: Buffer.from(value),
  }))
const picker = (page: Page) => page.locator('#s2 input[type=file]')
test.beforeEach(async ({ page }) => {
  const user = { id: 1, name: 'GV', role: 'instructor', status: 'ACTIVE' }
  const problems = [1, 2].map((id) => ({
    ...initialProblem,
    id,
    ownerId: id,
    slug: 'tong',
    tests: [{ input: '2 3', expected: '5', sample: false, weight: 2 }],
  }))
  await page.route('**/api/me', (route) => route.fulfill({ json: user }))
  await page.route('**/api/data', (route) =>
    route.fulfill({ json: { problems, classes: [], assignments: [], users: [], jobs: [], ranks: [] } }),
  )
  await page.goto('/teacher/problems/new')
})

test('F26 F27 xem trước độc lập, sửa, loại bỏ, thêm, hủy và thay thế', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  const apply = dialog.getByRole('button', { name: 'Áp dụng', exact: true })
  await picker(page).setInputFiles([...pair(), ...pair('02', '7 8', '15')])
  await expect(dialog).toContainText('7 8', { timeout: 2500 })
  await dialog
    .getByRole('button', { name: /Bỏ test/ })
    .last()
    .click()
  const weight = dialog.getByLabel('Trọng số', { exact: true })
  for (const v of ['-1', '0.5', '100001', '']) {
    await weight.fill(v)
    await expect(apply).toBeDisabled()
  }
  await weight.fill('0')
  await expect(dialog).toContainText(/tổng trọng số bằng 0/i)
  await weight.fill('7')
  await dialog.getByLabel('Loại test').selectOption('1')
  await apply.click()
  await expect(page.getByLabel('Trọng số', { exact: true })).toHaveValue('7')
  await picker(page).setInputFiles(pair())
  await expect(dialog).toContainText(/trùng/i)
  await page.keyboard.press('Escape')
  await expect(page.locator('.test')).toHaveCount(1)
  await picker(page).setInputFiles(pair('03', '8 8', '16'))
  await expect(dialog).toContainText('2 test')
  await dialog.getByLabel('Thay thế').check()
  await apply.click()
  await expect(page.getByRole('button', { name: 'Xác nhận thay thế' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Xác nhận thay thế' })).toHaveCount(0)
  await expect(page.locator('.test textarea').first()).toHaveValue('2 3')
  await expect(dialog).toContainText('8 8')
  await dialog.getByLabel('Thay thế').check()
  await apply.click()
  await page.getByRole('button', { name: 'Xác nhận thay thế' }).click()
  await expect(page.locator('.test textarea').first()).toHaveValue('8 8')
  await expect(page.locator('.test')).toHaveCount(1)
  await expect(page).toHaveURL(/problems\/new/)
})

test('F27 phải xác nhận từng ô rỗng', async ({ page }) => {
  await picker(page).setInputFiles(pair('empty', '', ''))
  const d = page.getByRole('dialog')
  const apply = d.getByRole('button', { name: 'Áp dụng' })
  await expect(apply).toBeDisabled()
  await d.getByLabel('Input rỗng').check()
  await expect(apply).toBeDisabled()
  await d.getByLabel('Output rỗng').check()
  await apply.click()
  await expect(page.getByLabel('Input rỗng')).toBeChecked()
  await expect(page.getByLabel('Output rỗng')).toBeChecked()
})

for (const name of ['01.in', '01.out', 'mau-test-case.zip', 'mau-test-case.xlsx']) {
  test('F23 F24 F28 tải mẫu ' + name, async ({ page }) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name, exact: true }).click(),
    ])
    expect(file.suggestedFilename()).toBe(name)
    const buffer = await readFile(await file.path())
    expect(buffer.equals(await readFile('public/templates/' + name))).toBe(true)
    if (!name.startsWith('mau')) return
    await picker(page).setInputFiles({ name, mimeType: '', buffer })
    const d = page.getByRole('dialog')
    await expect(d.getByLabel('Loại test')).toHaveCount(5)
    await expect(d.locator('select option:checked').filter({ hasText: 'Công khai' })).toHaveCount(2)
    await d.getByRole('button', { name: 'Áp dụng' }).click()
    await expect(page.locator('.test')).toHaveCount(5)
  })
}

for (const format of ['zip', 'xlsx']) {
  test('F29 xuất và nhập lại ' + format, async ({ page }) => {
    await page.goto('/teacher/problems/2/edit')
    await expect(page.getByText(/chưa được cấp quyền/)).toBeVisible()
    await expect(page.getByRole('button', { name: /Xuất ZIP/ })).toHaveCount(0)
    await page.goto('/teacher/problems/1/edit')
    const button = page.getByRole('button', { name: 'Xuất ' + format.toUpperCase() })
    await button.click()
    await expect(page.getByRole('dialog')).toContainText('test ẩn')
    await page.keyboard.press('Escape')
    await button.click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Xuất cả test ẩn' }).click(),
    ])
    expect(file.suggestedFilename()).toBe('tong-testcases.' + format)
    await picker(page).setInputFiles({
      name: file.suggestedFilename(),
      mimeType: '',
      buffer: await readFile(await file.path()),
    })
    const d = page.getByRole('dialog')
    await expect(d).toContainText('2 3')
    await expect(d.getByLabel('Loại test')).toHaveValue('0')
    await expect(d.getByLabel('Trọng số')).toHaveValue('2')
    await expect(d).toContainText(/trùng/)
  })
}

test('F30 kéo thả ở 360px, Escape và chọn lại bằng bàn phím', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const transfer = await page.evaluateHandle(() => {
    const dt = new DataTransfer()
    dt.items.add(new File(['4 6'], 'a'.repeat(90) + '.in'))
    dt.items.add(new File(['10'], 'a'.repeat(90) + '.out'))
    return dt
  })
  await page.locator('.caseTransfer').dispatchEvent('drop', { dataTransfer: transfer })
  const d = page.getByRole('dialog')
  await expect(d).toContainText('4 6')
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  const button = page.getByRole('button', { name: 'Chọn tệp test' })
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.press('Enter')])
  await chooser.setFiles(pair())
  await expect(d).toContainText('2 3')
  await d.getByRole('button', { name: 'Hủy' }).click()
  await expect(page.locator('.test')).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('F27 nhiều tệp thiếu cặp không ghi vào bản nháp', async ({ page }) => {
  await picker(page).setInputFiles([pair('mot')[0], pair('hai')[1]])
  const d = page.getByRole('dialog')
  await expect(d).toContainText('mot')
  await expect(d).toContainText('hai')
  await expect(d.getByRole('button', { name: 'Áp dụng' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('.test')).toHaveCount(0)
})
