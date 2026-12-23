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
    open: Date.now() + 3600000,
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

test('F05 F09 giữ lịch sử, không xóa hoặc sao chép lịch đã hết hạn', async ({ page }) => {
  const writes = await edit(page, {
    status: 'ASSIGNED',
    open: Date.now() - 86400000,
    due: Date.now() - 3600000,
  })
  await expect(page.getByRole('button', { name: 'Xóa nháp' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  await expect(page.getByRole('dialog')).toContainText('không giữ lịch')
  await page.keyboard.press('Escape')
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

test('N3 B13-14 thiếu đề chỉ lưu được nháp', async ({ page }) => {
  const writes = await edit(page)
  await page.getByRole('button', { name: 'Giao bài' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('ít nhất một đề')
  await expect(page.getByPlaceholder('Tìm đề đã xuất bản')).toBeFocused()
  expect(writes).toHaveLength(0)
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect.poll(() => writes.length).toBe(1)
  expect(JSON.parse(writes[0]).status).toBe('DRAFT')
})

test('N3 Q50 đóng sớm vẫn giữ được hạn hợp lệ', async ({ page }) => {
  await edit(page, { status: 'ASSIGNED', open: Date.now() - 60000, closedAt: Date.now() - 1000 })
  await expect(page.getByText(/có thể giữ nguyên hạn/i)).toBeVisible()
  await page.getByRole('button', { name: 'Mở lại' }).click()
  await expect(page.getByRole('dialog')).toContainText('Giữ nguyên hạn nộp')
})

test('N3 FOCUS-150 thanh thao tác không che ô Mở lúc khi Tab', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 })
  await edit(page, { id: 0 })
  const title = page.getByLabel('Tên bài thực hành')
  await title.fill('Bài mới')
  await page.getByRole('button', { name: 'Giao bài' }).click()
  await title.click()
  await page.keyboard.press('Tab')
  const open = page.getByLabel('Mở lúc')
  await expect(open).toBeFocused()
  await expect.poll(() => open.evaluate(el => {
    const box = el.getBoundingClientRect()
    return box.bottom <= innerHeight && document.elementFromPoint(box.x + 8, box.bottom - 2) === el
  })).toBe(true)
})

test('N3 DATE-01 giữ ngày nhập dở qua phút và chặn lưu thiếu giờ', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-23T12:00:30Z') })
  const writes = await edit(page, { id: 0 })
  await page.getByLabel('Tên bài thực hành').fill('Nhập dở')
  await page.keyboard.press('Tab')
  const open = page.getByLabel('Mở lúc')
  await expect(open).toBeFocused()
  await page.keyboard.type('0809')
  const partial = () => open.evaluate((el: HTMLInputElement) => el.validity.badInput)
  expect(await partial()).toBe(true)
  await page.clock.fastForward(65000)
  await page.getByLabel('Tên bài thực hành').fill('Đổi tên')
  expect(await partial()).toBe(true)
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page.getByRole('alert')).toContainText('nhập đủ')
  expect(writes).toHaveLength(0)
})

test('F09 giờ mở trôi qua khi đang xác nhận giao bài', async ({ page }) => {
  const now = Date.now()
  await page.clock.setFixedTime(now)
  const writes = await edit(page, { open: now + 60000, due: now + 120000, items: [{ pid: 1, max: 10 }] })
  await page.getByRole('button', { name: 'Giao bài' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.clock.setFixedTime(now + 60000)
  await dialog.getByRole('button', { name: 'Giao bài' }).click()
  await expect(page.getByRole('alert')).toContainText('tương lai')
  expect(writes).toHaveLength(0)
})

test('F32–34 giờ máy chủ, hạn muộn và nháp', async ({ page }) => {
  const writes = await edit(page, { id: 0 })
  const open = page.getByLabel('Mở lúc')
  await expect(open).toHaveAttribute('min', /^\d{4}-/)
  await page.getByLabel('Tên bài thực hành').fill('Tuần 2')
  await open.fill('2020-01-01T01:00')
  await page.getByLabel('Hạn nộp').fill('2099-01-01T01:00')
  await page.getByRole('button', { name: 'Lưu nháp' }).click()
  await expect(page.getByRole('alert')).toContainText('Mở lúc')
  await expect(page.getByLabel('Tên bài thực hành')).toHaveValue('Tuần 2')
  expect(writes).toEqual([])
})
test('F37–41 lớp cố định và đóng giữ lịch mặc định', async ({ page }) => {
  const writes = await edit(page, { status: 'ASSIGNED', open: Date.now() - 60000, delay: true })
  await expect(page.getByText('Lớp học · LT · Lập trình')).toBeVisible()
  await expect(page.getByLabel('Lớp nhận bản sao')).toHaveCount(0)
  await page.getByRole('button', { name: 'Đóng ngay' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByRole('checkbox')).not.toBeChecked()
  await modal.getByLabel('Lý do').fill('Kết thúc')
  await modal.getByRole('button', { name: 'Đóng ngay' }).click()
  await expect(modal.getByRole('alert')).toBeVisible()
  expect(JSON.parse(writes[0])).toEqual({ publishNow: false, reason: 'Kết thúc' })
})
for (const released of [true, false])
  test('F42–43 mở lại, đã công bố = ' + released, async ({ page }) => {
    const writes = await edit(page, {
      status: 'ASSIGNED',
      open: Date.now() - 60000,
      closedAt: Date.now() - 5000,
      delay: true,
      publishAt: Date.now() + (released ? -5000 : 600000),
    })
    const button = page.getByRole('button', { name: 'Mở lại' })
    if (released) {
      await expect(page.getByText(/Đã công bố kết quả trì hoãn/)).toBeVisible()
      await expect(button).toHaveCount(0)
      return
    }
    await page.getByLabel('Hạn nộp').fill('2099-01-01T01:00')
    await button.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Mở lại' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    expect(JSON.parse(writes[0])).toEqual({ due: Date.parse('2099-01-01T01:00+07:00'), end: 0 })
  })
test('F45–52 đọc lý do sau khi mất quyền lớp', async ({ page }) => {
  let read = false
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 2, name: 'Minh', role: 'student', status: 'ACTIVE' } }),
  )
  await page.route('**/api/data', (r) =>
    r.fulfill({
      json: { classes: [], assignments: [], users: [], jobs: [], problems: [], ranks: {}, now: Date.now() },
    }),
  )
  await page.route('**/api/notifications**', (r) => {
    if (r.request().method() === 'POST') {
      expect(r.request().url()).toContain('/notifications/9/read')
      read = true
      return r.fulfill({ json: { ok: true } })
    }
    return r.fulfill({
      json: {
        items: [
          { id: 9, category: 'class', created: Date.now(), title: 'Rời lớp', body: 'Đã chuyển nhóm', read },
        ],
        total: 1,
        unread: read ? 0 : 1,
      },
    })
  })
  await page.goto('/notifications')
  await expect(page.getByText('Đã chuyển nhóm')).toBeVisible()
  await page.getByRole('button', { name: 'Đánh dấu đã đọc' }).click()
  await expect(page.getByText('Đã đọc', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Đã đọc', { exact: true })).toBeVisible()
})

test('T21 gia hạn riêng hạn muộn giữ giờ mở và hạn chính đã qua', async ({ page }) => {
  const open = Date.now() - 86400000,
    due = Date.now() - 600000
  const writes = await edit(page, { status: 'ASSIGNED', open, due, end: Date.now() + 600000 })
  await page.getByLabel('Hạn muộn', { exact: true }).fill('2098-01-01T08:00')
  await page.getByRole('button', { name: 'Gia hạn' }).click()
  const dialog = page.getByRole('dialog')
  for (const text of ['Bài tuần 1', 'Lập trình', 'UTC+7', 'Lịch cũ', 'Lịch mới', '08:00', '2098'])
    await expect(dialog).toContainText(text)
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  expect(writes).toHaveLength(0)
  await page.getByRole('button', { name: 'Gia hạn' }).click()
  await dialog.getByRole('button', { name: 'Gia hạn' }).click()
  await expect(page.getByRole('alert')).toContainText('Giữ dữ liệu thử')
  expect(JSON.parse(writes[0])).toMatchObject({ open, due, end: Date.parse('2098-01-01T08:00+07:00') })
})
