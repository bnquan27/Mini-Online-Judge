import { test, expect, type Page } from '@playwright/test'
import Excel from 'exceljs'
import { initialAssignment, initialProblem } from '../src/shared/model'

async function fixture(page: Page, limit: number) {
  const classroom = {
    id: 21,
    code: 'QA3',
    name: 'Lớp QA',
    status: 'ACTIVE',
    instructorName: 'An',
    memberCount: 1,
  }
  const assignment = {
    ...initialAssignment,
    id: 12,
    classId: 21,
    title: 'Bài QA',
    status: 'ASSIGNED',
    limit,
    delay: true,
    due: Date.now() + 600000,
    items: [{ pid: 7, max: 5 }],
  }
  const problem = {
    ...initialProblem,
    id: 7,
    title: 'Tổng',
    status: 'PRIVATE',
    statement: 'Tính tổng',
    languages: ['py'],
    py: 'print(1)',
  }
  let used = limit
  const data = () => ({
    classroom,
    classes: [classroom],
    jobs: Array.from({ length: limit }, (_, i) => ({
      id: i + 1,
      aid: 12,
      pid: 7,
      kind: 'SUBMIT',
      language: 'py',
      created: Date.now(),
      status: 'HELD',
    })),
    attemptsUsed: { 12: { 7: used } },
    assignments: [assignment],
    problems: [problem],
    ranks: {},
    users: [],
    now: Date.now(),
    offline: true,
  })
  await page.route('**/api/me', (r) =>
    r.fulfill({
      json: { id: 8, role: limit ? 'student' : 'instructor', status: 'ACTIVE', name: 'An' },
    }),
  )
  for (const path of ['data', 'classes/21'])
    await page.route('**/api/' + path, (r) => r.fulfill({ json: data() }))
  return () => {
    used--
  }
}

for (const limit of [1, 2])
  test('C3 HELD trả lại lượt lỗi với giới hạn ' + limit, async ({ page }) => {
    const release = await fixture(page, limit)
    await page.goto('/assignments/12/problems/7')
    const submit = page.getByRole('button', { name: /Nộp bài/ }).first()
    await expect(submit).toBeVisible()
    await expect(submit).toBeDisabled()
    await expect(page.getByText(/Còn 0 lượt nộp/)).toBeVisible()
    release()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(submit).toBeEnabled()
    await expect(page.getByText(/Còn 1 lượt nộp/)).toBeVisible()
    const confirmation = page.waitForEvent('dialog')
    const click = submit.click()
    const dialog = await confirmation
    expect(dialog.message()).toContain('lượt cuối')
    await dialog.dismiss()
    await click
    await page.goto('/classes/21/assignments/12')
    await expect(
      page.getByRole('row').filter({ hasText: 'Tổng' }).getByRole('cell').nth(3),
    ).toHaveText(String(limit - 1))
  })

test('C3 trạng thái biên nhận và điểm đã chọn trên UI và Excel', async ({ page }) => {
  await fixture(page, 0)
  const cases = [
    ['NONE', null, 'Chưa nộp'],
    ['PENDING', null, 'Đang chấm'],
    ['RUNNING', null, 'Đang chấm'],
    ['SYSTEM_ERROR', null, 'Lỗi hệ thống'],
    ['GRADED', 0, 'Đã chấm'],
    ['RUNNING', 4, 'Đang chấm'],
    ['SYSTEM_ERROR', 3, 'Lỗi hệ thống'],
  ] as const
  await page.route('**/api/classes/21/grades', (r) =>
    r.fulfill({
      json: cases.map(([latestStatus, score], i) => ({
        assignmentId: 12,
        studentId: i + 1,
        code: 'SV' + i,
        name: 'An ' + i,
        total: score ?? 0,
        items: [
          { pid: 7, submissionId: score === null ? null : i + 1, score: score ?? 0, latestStatus },
        ],
      })),
    }),
  )
  await page.goto('/teacher/classes/21/grades/12')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  const book = new Excel.Workbook()
  await book.xlsx.readFile(await (await download).path())
  for (const [i, [, score, status]] of cases.entries()) {
    const row = page.getByRole('row').filter({ hasText: 'SV' + i })
    await expect(row.getByRole('cell').last()).toHaveText(status)
    const sheet = book.worksheets[0]
    expect(sheet.getCell('C' + (i + 3)).value).toBe(score)
    expect(sheet.getCell('E' + (i + 3)).value).toBe(status)
  }
})

test('C3 giữ tổng gốc khi làm tròn và bỏ mã xếp hạng cũ', async ({ page }) => {
  await fixture(page, 0)
  const items = [7, 8, 9].map((pid) => ({ pid, max: 1 }))
  await page.route('**/api/classes/21', (r) =>
    r.fulfill({
      json: {
        classroom: { id: 21, name: 'QA', status: 'ACTIVE' },
        assignments: [
          { ...initialAssignment, id: 12, classId: 21, title: 'Bài QA', status: 'ASSIGNED', items },
        ],
        jobs: [],
        users: [],
        problems: [],
        ranks: {},
        attemptsUsed: {},
      },
    }),
  )
  await page.route('**/api/classes/21/grades', (r) =>
    r.fulfill({
      json: [
        {
          assignmentId: 12,
          studentId: 1,
          code: 'SV1',
          name: 'An',
          total: 1,
          items: items.map(({ pid }) => ({
            pid,
            submissionId: pid,
            score: 1 / 3,
            latestStatus: 'GRADED',
          })),
        },
      ],
    }),
  )
  await page.route('**/api/classes/21/ranking', (r) =>
    r.fulfill({ json: { 12: [{ name: 'Ẩn danh 1', rank: 1, values: [1, 0] }] } }),
  )
  await page.goto('/teacher/classes/21/grades')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  const book = new Excel.Workbook()
  await book.xlsx.readFile(await (await download).path())
  expect(book.worksheets[0].getRow(3).values).toEqual([
    ,
    'SV1',
    'An',
    0.33,
    0.33,
    0.33,
    1,
    'Đã chấm',
  ])
  expect(book.worksheets[0].getCell('F2').note).toContain('chưa làm tròn')
  await page.goto('/teacher/classes/21/leaderboard?rank=999')
  await expect(page.getByText('Ẩn danh 1')).toBeVisible()
})
