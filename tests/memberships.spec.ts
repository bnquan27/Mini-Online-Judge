import { test, expect, type Page } from '@playwright/test'
import Excel from 'exceljs'
const { Workbook } = Excel

test('N3 Q67 thông báo mời cũ không khẳng định lời mời còn hiệu lực', async ({ page }) => {
  await setup(page)
  await page.route('**/api/me', r => r.fulfill({ json: { id: 8, role: 'student', name: 'Bình', status: 'ACTIVE' } }))
  const items = ['Lời mời đã được thu hồi', 'Bạn được mời tham gia lớp'].map((title, id) =>
    ({ id: id + 1, category: 'class', title, body: 'CPP · Nhập môn', created: Date.now(), read: true }))
  await page.route('**/api/notifications**', r => r.fulfill({ json: { items, total: 2, unread: 0 } }))
  await page.goto('/notifications')
  const invite = page.locator('section').filter({ hasText: 'Bạn được mời tham gia lớp' })
  await expect(invite.getByRole('link')).toHaveAttribute('href', '/classes/invitations')
  await expect(invite).toContainText('đã được xử lý hoặc thu hồi')
  await expect(page.locator('section').filter({ hasText: 'Lời mời đã được thu hồi' }).getByRole('link')).toHaveCount(0)
})

const classroom = {
  id: 21,
  code: 'CPP',
  name: 'Nhập môn',
  status: 'ACTIVE',
  instructorName: 'An',
  memberCount: 1,
}
async function setup(page: Page) {
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 7, role: 'instructor', name: 'An', status: 'ACTIVE' } }),
  )
  await page.route('**/api/data', (r) =>
    r.fulfill({
      json: {
        classes: [classroom],
        jobs: [],
        assignments: [],
        problems: [],
        ranks: {},
        users: [],
        now: Date.now(),
      },
    }),
  )
  await page.route('**/api/classes/21', (r) =>
    r.fulfill({
      json: { classroom, users: [], assignments: [], problems: [], jobs: [], ranks: {} },
    }),
  )
  await page.route('**/api/classes/21/members?*', (r) =>
    r.fulfill({
      json: {
        total: 1,
        pageSize: 20,
        page: 1,
        items: [
          { studentId: 8, code: 'SV08', name: 'Bình', email: 'test@example.org', status: 'ACTIVE' },
        ],
      },
    }),
  )
}
test('B7 · chỉ gửi dòng Excel hợp lệ một lần và xuất đúng thành viên', async ({ page }) => {
  await setup(page)
  const input = new Workbook(),
    sheet = input.addWorksheet('Mời')
  sheet.addRows([
    ['MSSV', 'Email'],
    ['SV01', ''],
    ['SV02', ''],
    ['SV03', ''],
    ['SV04', ''],
    ['SV01', ''],
  ])
  const received: unknown[] = []
  await page.route('**/api/classes/21/invite/preview', (r) =>
    r.fulfill({
      json: [
        { message: null },
        { message: 'Đã tham gia lớp.' },
        { message: null },
        { message: null },
        { message: 'Trùng sinh viên trong tệp.' },
      ],
    }),
  )
  await page.route('**/api/classes/21/invite', (r) => {
    received.push(r.request().postDataJSON())
    if (received.length === 2) return r.fulfill({ status: 429, json: { message: 'Rate limit' } })
    return r.fulfill({ json: { status: 'INVITED' } })
  })
  await page.goto('/teacher/classes/21/members')
  await expect(page.getByText('SV08')).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất danh sách' }).click()
  const file = await downloading
  const output = new Workbook()
  await output.xlsx.readFile(await file.path())
  expect(output.worksheets[0].getCell('A2').value).toBe('SV08')
  await page.getByRole('button', { name: 'Mời từ Excel' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'lop.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await input.xlsx.writeBuffer()),
  })
  await expect(page.getByText('Đã tham gia lớp.')).toBeVisible()
  await expect(page.getByText('Trùng sinh viên trong tệp.')).toBeVisible()
  expect(received).toEqual([])
  await page.getByRole('button', { name: 'Gửi 3 lời mời' }).click()
  await expect(page.getByText(/Thử lại sau một phút/)).toBeVisible()
  expect(received).toEqual([{ code: 'SV01' }, { code: 'SV03' }])
  await page.getByRole('button', { name: 'Gửi 2 lời mời' }).click()
  await expect(page.getByText('Đã gửi', { exact: true })).toHaveCount(3)
  expect(received).toEqual([{ code: 'SV01' }, { code: 'SV03' }, { code: 'SV03' }, { code: 'SV04' }])
  await expect(page.getByRole('button', { name: /Gửi .* lời mời/ })).toBeDisabled()
})

test('B6/B7 · bảng điểm lấy đúng bài, xuất Excel và giữ tên ẩn danh', async ({ page }) => {
  await setup(page)
  await page.route('**/api/classes/21', (r) =>
    r.fulfill({
      json: {
        classroom,
        assignments: [
          {
            id: 12,
            classId: 21,
            title: 'Bài 12',
            status: 'OPEN',
            items: [{ pid: 1 }],
            due: 1,
            anonymous: true,
          },
        ],
        problems: [{ id: 1, title: 'Hàm' }],
        jobs: [],
        users: [],
        ranks: {},
      },
    }),
  )
  await page.route('**/api/classes/21/grades', (r) =>
    r.fulfill({
      json: [
        {
          studentId: 8,
          name: 'Bình',
          code: 'SV08',
          assignmentId: 12,
          total: 8.25,
          items: [{ pid: 1, score: 8.25, submissionId: 88, latestStatus: 'GRADED' }],
        },
        {
          studentId: 10,
          name: 'An',
          code: 'SV10',
          assignmentId: 12,
          total: 0,
          items: [{ pid: 1, score: 0, submissionId: null, latestStatus: 'NONE' }],
        },
        { studentId: 9, name: 'Lệch bài', code: 'SV09', assignmentId: 13, total: 0, items: [] },
      ],
    }),
  )
  await page.route('**/api/classes/21/ranking', (r) =>
    r.fulfill({ json: { 12: [{ name: 'Ẩn danh 7', rank: 1, self: false, values: [8.25, 0] }] } }),
  )
  await page.goto('/teacher/classes/21/grades')
  await expect(page.getByText('SV08')).toBeVisible()
  await expect(page.getByText('Lệch bài')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /8[.,]25/ })).toHaveAttribute(
    'href',
    '/submissions/88',
  )
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  const book = new Workbook()
  await book.xlsx.readFile(await (await pending).path())
  expect(book.worksheets[0].rowCount).toBe(4)
  expect(book.worksheets[0].getCell('C4').value).toBeNull()
  expect(book.worksheets[0].getCell('E4').value).toBe('Chưa nộp')
  expect(book.worksheets[0].getCell('D3').value).toBe(8.25)
  await page.getByRole('navigation', { name: 'Điều hướng lớp' }).getByText('Xếp hạng').click()
  await expect(page.getByText('Ẩn danh 7')).toBeVisible()
  await expect(page.getByText('Bình')).toHaveCount(0)
})
test('B6 · sinh viên không thấy bài chưa công bố', async ({ page }) => {
  await setup(page)
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 8, role: 'student', name: 'Bình', status: 'ACTIVE' } }),
  )
  await page.route('**/api/classes/21', (r) =>
    r.fulfill({
      json: {
        classroom,
        assignments: [
          {
            id: 12,
            classId: 21,
            title: 'Bài 12',
            status: 'OPEN',
            delay: true,
            due: Date.now() + 3600000,
            items: [],
          },
        ],
        problems: [],
        jobs: [],
        users: [],
        ranks: {},
      },
    }),
  )
  await page.route('**/api/classes/21/grades', (r) => r.fulfill({ json: [] }))
  await page.goto('/classes/21/grades')
  await expect(page.getByText(/Chưa có bảng điểm/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xuất Excel' })).toHaveCount(0)
})
