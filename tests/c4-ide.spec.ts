import { test, expect } from '@playwright/test'
import { initialAssignment, initialProblem } from '../src/shared/model'

test.beforeEach(async ({ page }) => {
  const problem = {
    ...initialProblem,
    id: 1,
    title: 'Tổng',
    status: 'PUBLIC',
    practiceAllowed: true,
    languages: ['py'],
    py: 'print(1)',
    tests: [{ input: '1 2', expected: '3', sample: true, weight: 1 }],
  }
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 8, role: 'student', status: 'ACTIVE', name: 'An' } }),
  )
  await page.route('**/api/data', (r) =>
    r.fulfill({
      json: {
        problems: [problem],
        jobs: [],
        assignments: [
          {
            ...initialAssignment,
            id: 12,
            title: 'Bài xem thử',
            status: 'ASSIGNED',
            due: Date.now() + 600000,
            limit: 1,
            items: [{ pid: 1, max: 10 }],
          },
        ],
        attemptsUsed: {},
        classes: [],
        users: [],
        ranks: {},
        now: Date.now(),
        offline: true,
      },
    }),
  )
})

test('N02 · Nút nộp và Ctrl+Enter cùng giải thích lượt tạm giữ', async ({ page }) => {
  await page.goto('/assignments/12/problems/1')
  const submit = page.getByRole('button', { name: 'Nộp bài' })
  await expect(submit).toBeEnabled()
  const message = /tạm giữ một lượt.*hoàn lượt.*máy chấm.*lỗi/
  await expect(page.locator('main > .notice')).toContainText(message)
  const dialogs: string[] = []
  for (const send of [() => submit.click(), () => page.keyboard.press('Control+Enter')]) {
    await send()
    const dialog = page.getByRole('dialog')
    dialogs.push(await dialog.innerText())
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
  expect(dialogs).toHaveLength(2)
  expect(dialogs[0]).toMatch(message)
  expect(dialogs[0]).toContain('lượt cuối')
  expect(dialogs[1]).toBe(dialogs[0])
  expect(dialogs[0]).not.toContain('SYSTEM_ERROR')
  await expect(page.locator('main > .notice')).not.toContainText('SYSTEM_ERROR')
  await expect(submit).toBeEnabled()
})

for (const width of [768, 900, 1366])
  test('N03 · Điều hướng vạch chia ở ' + width + ' px', async ({ page }) => {
    await page.setViewportSize({ width, height: 768 })
    await page.goto('/assignments/12/problems/1')
    const bar = page.getByRole('separator', { name: 'Đề bài và mã nguồn' })
    await expect(bar).toHaveAttribute('aria-orientation', 'vertical')
    await expect(bar).toHaveAttribute('aria-disabled', String(width < 1024))
    await expect(bar).toHaveAttribute('tabindex', width < 1024 ? '-1' : '0')
    await page.getByRole('button', { name: 'Lịch sử', exact: true }).click()
    await page.keyboard.press('Tab')
    if (width < 1024) {
      await expect(bar).not.toBeFocused()
    } else {
      await expect(bar).toBeFocused()
      const value = await bar.getAttribute('aria-valuenow')
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => bar.getAttribute('aria-valuenow')).not.toBe(value)
    }
  })

test('C05 C06 C24 · Xem thử và cỡ chữ trên điện thoại', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/problems/1')
  for (const name of ['Đề bài', 'Kiểm thử', 'Lịch sử', 'Mã nguồn']) {
    await page.getByRole('button', { name, exact: true }).click()
    const notice = page.getByText(/Chưa kết nối máy chấm/)
    await expect(notice).toBeInViewport({ ratio: 1 })
    await expect(notice).toContainText('liên hệ giảng viên')
    await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeInViewport({ ratio: 1 })
  }
  await page.getByTitle('Cài đặt').click()
  await expect(page.getByText(/Docker/)).toHaveCount(0)
  await page.getByRole('slider').press('ArrowRight')
  await expect(page.getByText(/14 px.*mặc định 13 px/)).toBeVisible()
})

test('C14 C15 · Vùng đang chọn và phím điều chỉnh kích thước', async ({ page }) => {
  await page.goto('/problems/1')
  for (const [first, second] of [
    ['Đề bài', 'Lịch sử'],
    ['Mẫu 1', '+ Tùy chỉnh'],
  ]) {
    const a = page.getByRole('button', { name: first, exact: true })
    const b = page.getByRole('button', { name: second, exact: true })
    await expect(a).toHaveAttribute('aria-pressed', 'true')
    await b.click()
    await expect(a).toHaveAttribute('aria-pressed', 'false')
    await expect(b).toHaveAttribute('aria-pressed', 'true')
  }
  for (const [name, key] of [
    ['Đề bài và mã nguồn', 'ArrowRight'],
    ['Mã nguồn và kiểm thử', 'ArrowUp'],
  ]) {
    const bar = page.getByRole('separator', { name })
    await expect(bar).toBeVisible()
    const value = await bar.getAttribute('aria-valuenow')
    await bar.press(key)
    await expect.poll(() => bar.getAttribute('aria-valuenow')).not.toBe(value)
  }
})

for (const verdict of ['WA', 'CE'])
  test('C25 C26 · ' + verdict, async ({ page }) => {
    const id = verdict === 'WA' ? 901 : 902
    await page.route('**/api/submissions/' + id, (r) =>
      r.fulfill({
        json: {
          id,
          verdict,
          pid: 1,
          title: 'Tổng',
          name: 'An',
          created: Date.now(),
          language: 'py',
          source: 'print(1)',
          status: 'DONE',
          kind: 'SUBMIT',
          total: 2,
          output: verdict === 'CE' ? 'SyntaxError' : '',
          results:
            verdict === 'CE'
              ? []
              : [
                  { index: 1, verdict, input: '1 2', expected: '3', stdout: '1', ms: 10 },
                  { index: 2, verdict, hidden: true },
                ],
        },
      }),
    )
    await page.goto('/submissions/' + id)
    if (verdict === 'CE') {
      await expect(page.getByText('SyntaxError')).toBeVisible()
      await expect(page.getByText('Chưa chạy kiểm thử')).toBeVisible()
      await expect(page.getByText(/test đạt/)).toHaveCount(0)
    } else {
      await expect(page.locator('summary')).toContainText('WA · Sai đáp án')
      await expect(page.getByText(/Test ẩn · WA · Sai đáp án/)).toBeVisible()
      for (const label of ['Dữ liệu vào', 'Kết quả mong đợi', 'Kết quả thực tế'])
        await expect(page.locator('.diff')).toContainText(label)
    }
  })

for (const width of [320, 360, 390, 1366])
  test('N17 N21 N23 N24 trạng thái lưu nháp ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/problems/1')
    if (width < 768) await page.getByRole('button', { name: 'Mã nguồn' }).click()
    await page.locator('.monaco-editor').first().click()
    await page.keyboard.insertText('print(4321)')
    const status = page.getByRole('status', { name: 'Đã lưu' })
    if (width >= 360) {
      expect(await status.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12)
    }
    await expect(status.locator('svg')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTitle('Toàn màn hình')).toBeInViewport({ ratio: 1 })
    const info = status.getByRole('button', { name: 'Đã lưu, xem nơi lưu bản nháp' })
    await expect(info).toBeVisible({ timeout: 2000 })
    if (width === 1366) await info.press('Enter')
    else await info.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('trình duyệt này')
    await page.keyboard.press('Escape')
    await expect(info).toBeFocused()
    await page.locator('.monaco-editor').first().click()
    await page.evaluate(() => {
      Object.defineProperty(window, 'localStorage', {
        value: new Proxy(
          {},
          {
            set() {
              throw new Error('quota')
            },
          },
        ),
      })
    })
    await page.keyboard.insertText('a')
    await expect(page.getByText(/Lưu thất bại/)).toBeVisible()
    await expect(status).toHaveCount(0)
  })
