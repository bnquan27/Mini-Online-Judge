import { expect, test, type Page } from '@playwright/test'
import { initialAssignment, type Assignment } from '../src/shared/model'

async function edit(page: Page, patch: Partial<Assignment> = {}) {
  const user = { id: 1, name: 'Minh', role: 'instructor', status: 'ACTIVE' }
  const classroom = { id: 1, name: 'Lập trình', code: 'LT', status: 'ACTIVE' }
  const assignment = {
    ...initialAssignment,
    id: 8,
    title: 'Bài tuần 1',
    classId: 1,
    open: Date.now() - 86400000,
    due: Date.now() + 86400000,
    ...patch,
  }
  const data = {
    classroom,
    classes: [classroom],
    problems: [],
    assignments: [assignment],
    users: [],
    jobs: [],
    ranks: [],
  }
  await page.route('**/api/me', (route) => route.fulfill({ json: user }))
  await page.route('**/api/data', (route) => route.fulfill({ json: data }))
  await page.route('**/api/classes/1', (route) => route.fulfill({ json: data }))
  const writes: string[] = []
  await page.route('**/api/assignments**', async (route) => {
    const req = route.request()
    writes.push(req.method() === 'DELETE' ? req.url().split('/').pop()! : JSON.stringify(req.postDataJSON()))
    await route.fulfill({ status: 400, json: { message: 'Giữ dữ liệu thử' } })
  })
  await page.goto('/teacher/classes/1/assignments/' + (assignment.id ? '8/edit' : 'new'))
  return writes
}

for (const action of ['Xóa nháp', 'Nhân bản'])
  test('F05 F08 xác nhận ' + action + ' và giữ dữ liệu khi lỗi', async ({ page }) => {
    const writes = await edit(page)
    const button = page.getByRole('button', { name: action, exact: true })
    await button.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Bài tuần 1')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(writes).toHaveLength(0)
    await button.click()
    await dialog.getByRole('button', { name: action, exact: true }).dblclick()
    await expect(page.getByRole('alert')).toContainText('Giữ dữ liệu thử')
    await expect(page.getByLabel('Tên bài thực hành')).toHaveValue('Bài tuần 1')
    expect(writes).toHaveLength(1)
    if (action === 'Xóa nháp') expect(writes[0]).toBe('8')
    else
      expect(JSON.parse(writes[0])).toMatchObject({
        id: 0,
        status: 'DRAFT',
        classId: 1,
      })
  })

test('F09 không tạo bài có hạn quá khứ hoặc giờ sai thứ tự', async ({ page }) => {
  const writes = await edit(page, { id: 0 })
  const due = page.getByLabel('Hạn nộp')
  await due.fill('2020-01-01T08:00')
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page.getByRole('alert')).toContainText('tương lai')
  await page.getByRole('button', { name: 'Giao bài' }).click()
  await expect(page.getByRole('alert')).toContainText('tương lai')
  await due.fill('2098-01-01T08:00')
  await page.getByLabel('Mở lúc').fill('2098-01-01T08:00')
  await page.getByRole('button', { name: 'Giao bài' }).click()
  await expect(page.getByRole('alert')).toContainText('sau giờ mở')
  await page.getByLabel('Mở lúc').fill('2098-01-01T07:00')
  await page.getByLabel('Cho nộp muộn').check()
  await page.getByLabel('Hạn muộn').fill('2098-01-01T08:00')
  await page.getByRole('button', { name: 'Giao bài' }).click()
  await expect(page.getByRole('alert')).toContainText('Hạn muộn')
  expect(writes).toHaveLength(0)
})

test('F05 F09 giữ lịch sử, không xóa hoặc nhân bản bài đã hết hạn', async ({ page }) => {
  const writes = await edit(page, {
    status: 'ASSIGNED',
    due: Date.now() - 3600000,
  })
  await expect(page.getByRole('button', { name: 'Xóa nháp' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  await expect(page.getByRole('alert')).toContainText('tương lai')
  await page.getByRole('button', { name: 'Lưu trữ' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(writes).toHaveLength(0)
})

test('F05 xóa nháp thành công về danh sách bài của lớp', async ({ page }) => {
  await edit(page)
  await page.route('**/api/assignments/8', (route) => {
    expect(route.request().method()).toBe('DELETE')
    return route.fulfill({ json: { ok: true } })
  })
  await page.getByLabel('Tên bài thực hành').fill('Chưa lưu')
  await page.getByRole('button', { name: 'Xóa nháp' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa nháp' }).click()
  await expect(page).toHaveURL(/\/teacher\/classes\/1\/assignments$/)
})

test('F09 hết hạn khi đang xác nhận bản sao', async ({ page }) => {
  const now = Date.now()
  await page.clock.setFixedTime(now)
  const writes = await edit(page, { due: now + 60000 })
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.clock.setFixedTime(now + 60000)
  await dialog.getByRole('button', { name: 'Nhân bản' }).click()
  await expect(page.getByRole('alert')).toContainText('tương lai')
  expect(writes).toHaveLength(0)
})
