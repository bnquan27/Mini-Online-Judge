import { test, expect } from '@playwright/test'
import Excel from 'exceljs'

const classroom = {
  id: 21,
  code: 'CPP',
  name: 'Nhập môn',
  status: 'ACTIVE',
  instructorName: 'An',
  memberCount: 1,
}
test.beforeEach(async ({ page }) => {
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
})

const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

test('F10 F11 xuất đủ trang và nhập lại đúng MSSV, email, số 0 đầu', async ({ page }) => {
  const members = Array.from({ length: 21 }, (_, i) => ({
    studentId: i + 1,
    code: String(i + 1).padStart(5, '0'),
    name: 'Nguyễn An ' + i,
    email: 'sv' + i + '@example.org',
    status: 'ACTIVE',
  }))
  await page.route('**/api/classes/21/members?*', (route) => {
    const p = Number(new URL(route.request().url()).searchParams.get('page'))
    return route.fulfill({
      json: { total: 21, page: p, pageSize: 20, items: members.slice((p - 1) * 20, p * 20) },
    })
  })
  const previews: unknown[] = []
  await page.route('**/api/classes/21/invite/preview', (route) => {
    const { rows } = route.request().postDataJSON()
    previews.push(rows)
    return route.fulfill({ json: rows.map(() => ({ message: null })) })
  })
  await page.goto('/teacher/classes/21/members')
  await expect(page.getByText('00001', { exact: true })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất danh sách' }).click()
  const file = await downloading
  const book = new Excel.Workbook()
  await book.xlsx.readFile(await file.path())
  const sheet = book.worksheets[0]
  expect(sheet.rowCount).toBe(22)
  expect(sheet.getRow(1).values).toEqual([undefined, 'MSSV', 'Họ tên', 'Email', 'Trạng thái'])
  members.forEach((m, i) => {
    expect(sheet.getRow(i + 2).values).toEqual([undefined, m.code, m.name, m.email, 'Đã tham gia'])
  })
  sheet.getCell('A2').value = 1
  sheet.getCell('A2').numFmt = '00000'
  await page.getByRole('button', { name: 'Mời từ Excel' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: file.suggestedFilename(),
    mimeType,
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
  })
  await expect(page.getByRole('button', { name: 'Gửi 21 lời mời' })).toBeEnabled()
  expect(previews).toEqual([members.map(({ code, email }) => ({ code, email }))])
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.xlsx',
    mimeType,
    buffer: Buffer.from('broken'),
  })
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toContainText('Không đọc được tệp Excel')
  await expect(dialog.getByRole('alert')).not.toContainText(/central directory|https?:/)
  await expect(dialog.getByRole('table')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Gửi 21 lời mời' })).toHaveCount(0)
})

test('F10 từ chối tệp hỏng hoặc trùng cột định danh trước khi gửi', async ({ page }) => {
  await page.goto('/teacher/classes/21/members')
  await page.getByRole('button', { name: 'Mời từ Excel' }).click()
  const picker = page.locator('input[type=file]')
  await picker.setInputFiles({ name: 'loi.xlsx', mimeType, buffer: Buffer.from('not a workbook') })
  const alert = page.getByRole('dialog').getByRole('alert')
  await expect(alert).toContainText('Không đọc được tệp Excel')
  const book = new Excel.Workbook()
  book.addWorksheet('Mời').addRows([['MSSV', ' mssv '], ['00001', '00002']])
  await picker.setInputFiles({ name: 'lop.xlsx', mimeType, buffer: Buffer.from(await book.xlsx.writeBuffer()) })
  await expect(alert).toContainText('Trùng cột MSSV')
  await expect(page.getByRole('button', { name: /Gửi .* lời mời/ })).toHaveCount(0)
})
