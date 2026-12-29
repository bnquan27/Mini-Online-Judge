import { test, expect, type Page } from '@playwright/test'
import { initialProblem } from '../src/shared/model'

async function openBank(page: Page, teacher: boolean, edit = false) {
  const classes = ['A', 'B', 'C', 'D'].map((name, i) => ({
    id: 21 + i,
    code: 'LT' + name,
    name: 'Lớp ' + name,
    ownerId: i === 3 ? 2 : 1,
    status: i === 2 ? 'ARCHIVED' : 'ACTIVE',
  }))
  const user = { role: teacher ? 'instructor' : 'student', name: 'An', id: teacher ? 1 : 9, status: 'ACTIVE' }
  const problem = {
    ...initialProblem,
    title: 'Tính tổng',
    statement: 'Cộng hai số',
    tests: [true, false].map((sample) => ({ input: '1 2', expected: '3', weight: 1, sample })),
    id: 31, slug:'tinh-tong',
    ownerId: 1,
    authorName: 'An',
    status: 'PUBLIC',
    classIds: teacher ? [21, 22] : [21, 22, 999],
    practiceAllowed: true,
  }
  const problems = [
    problem,
    { ...problem, id: 32, title: 'Nháp cũ', classIds: [], status: 'DRAFT', practiceAllowed: false },
    { ...problem, id: 33, title: 'Chỉ giao', classIds: [21], ownerId: 2, practiceAllowed: false },
    { ...problem, id: 34, title: 'Riêng tư', status: 'PRIVATE', ownerId: 2, practiceAllowed: false },
  ]
  await page.route('**/api/me', (r) => r.fulfill({ json: user }))
  await page.route('**/api/data', (r) =>
    r.fulfill({ json: { classes, problems, assignments: [], users: [], jobs: [], ranks: [] } }),
  )
  await page.goto((teacher ? '/teacher' : '') + '/problems' + (edit ? '/31/edit' : ''))
}

test('F21 lớp của đề, lọc nhiều lớp và chưa gán', async ({ page }) => {
  await openBank(page, true)
  const rows = page.locator('tbody tr')
  const select = page.getByRole('combobox', { name: 'Lớp', exact: true })
  await expect(rows).toHaveCount(2)
  for (const id of ['21', '22']) {
    await select.selectOption(id)
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Tính tổng')
  }
  await select.selectOption({ label: 'Chưa gán' })
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Nháp cũ')
})

test('F21 chỉ hiện đề được luyện tập, tác giả và lớp được biết', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openBank(page, false)
  const row = page.locator('tbody tr')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Tác giả: An')
  await expect(row).toContainText('LTA')
  await expect(row).not.toContainText('999')
  await expect(page.getByRole('combobox', { name: 'Lớp', exact: true })).not.toContainText('999')
  await page.getByRole('combobox', { name: 'Tác giả' }).selectOption({ label: 'An' })
  await expect(row).toContainText('Tính tổng')
})

test('F71–72 giữ bộ lọc và mở đúng bản sao ngoài bộ lọc', async ({ page }) => {
  await openBank(page, true)
  await page.route('**/api/problems', (r) => r.fulfill({ json: { id: 32 } }))
  await page.getByRole('searchbox').fill('tổng')
  await expect(page.getByRole('row').filter({ hasText: 'Nháp cũ' })).toHaveCount(0)
  const url = page.url()
  await page.getByRole('link', { name: 'Tính tổng' }).click()
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page).toHaveURL(url)
  await expect(page.getByRole('searchbox')).toHaveValue('tổng')
  await page.getByRole('link', { name: /Mở đề #32/ }).click()
  await expect(page).toHaveURL(/problems\/32\/edit$/)
})

test('F21 giữ hai lớp khi sửa, không cho công khai rỗng, chỉ gửi lớp đã chọn', async ({ page }) => {
  let saves = 0
  await page.route('**/api/problems', (r) => {
    saves++
    expect(r.request().postDataJSON()).toMatchObject({ classIds: [22], status: 'PUBLIC' })
    return r.fulfill({ json: { id: 31 } })
  })
  await openBank(page, true, true)
  const choices = page.getByRole('group', { name: 'Lớp luyện tập' }).getByRole('checkbox')
  await expect(choices).toHaveCount(2)
  for (const box of await choices.all()) {
    await expect(box).toBeChecked()
    await box.uncheck()
  }
  const save = page.getByRole('button', { name: 'Lưu thay đổi' })
  await save.click()
  await expect(page.getByRole('alert')).toContainText('ít nhất một lớp')
  expect(saves).toBe(0)
  await choices.last().check()
  await save.click()
  await expect(page).toHaveURL(/teacher\/problems$/)
  expect(saves).toBe(1)
})
