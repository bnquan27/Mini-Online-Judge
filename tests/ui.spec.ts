import { test, expect, type BrowserContext, type Page } from '@playwright/test'
let state: Awaited<ReturnType<BrowserContext['storageState']>>
test.beforeAll(async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL })
  await page.goto('/login')
  await page.getByLabel('Email').fill('student@demo.vn')
  await page.locator('[name=password]').fill(process.env.DEMO_PASSWORD || 'MiniJudge@123')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  state = await page.context().storageState()
  await page.close()
})
test.beforeEach(async ({ context }) => {
  await context.addCookies(state.cookies)
})
async function draft(page: Page) {
  await page.goto('/problems/1')
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await page.locator('.monaco-editor').first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('print(123)')
}
test('EDITOR-01 · Chuyển giữa C++ và Python giữ bản nháp sau khi tải lại', async ({ page }) => {
  await draft(page)
  await page.getByLabel('Ngôn ngữ').selectOption('cpp')
  await expect(page.locator('.view-lines')).not.toContainText('print(123)')
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await page.reload()
  await expect(page.locator('.view-lines')).toContainText('print(123)')
})
test('EDITOR-02 · Chỉ thay bản nháp sau khi xác nhận', async ({ page }) => {
  await draft(page)
  await page.getByTitle('Khôi phục mã mẫu').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.view-lines')).toContainText('print(123)')
  await page.getByTitle('Khôi phục mã mẫu').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
  await page.reload()
  await expect(page.locator('.view-lines')).toBeVisible()
  await expect(page.locator('.view-lines')).not.toContainText('print(123)')
})
test('EDITOR-02 · Sao chép và điều chỉnh cỡ chữ', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await draft(page)
  await page.getByTitle('Sao chép').click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('print(123)')
  await page.getByTitle('Cài đặt').click()
  await page.getByRole('slider').press('End')
  await page.keyboard.press('Escape')
  await expect(page.locator('.view-lines')).toHaveCSS('font-size', '24px')
})
test('EDITOR-02 · Mở toàn màn hình và kéo vùng chia', async ({ page }) => {
  await draft(page)
  await page.getByTitle('Toàn màn hình').click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  await page.getByTitle('Toàn màn hình').click()
  const bar = page.locator('[data-panel-resize-handle-id]').first()
  const rect = await bar.boundingBox()
  await page.mouse.move(rect!.x + 3, rect!.y + 80)
  await page.mouse.down()
  await page.mouse.move(rect!.x + 80, rect!.y + 80, { steps: 5 })
  await page.mouse.up()
  expect((await bar.boundingBox())!.x).toBeGreaterThan(rect!.x + 40)
  await page.getByTitle('Thu gọn kết quả').click()
  await expect(page.getByRole('button', { name: 'Mẫu 1' })).not.toBeInViewport()
  await page.getByTitle('Thu gọn kết quả').click()
  await expect(page.getByRole('button', { name: 'Mẫu 1' })).toBeInViewport()
})
test('UX · Đổi chủ đề, thu gọn thanh bên và giữ giao diện khi tải lại', async ({ page }) => {
  await page.goto('/dashboard')
  await page.getByLabel('Thu gọn thanh bên').click()
  await expect(page.getByText('Ngân hàng đề', { exact: true })).toBeHidden()
  await page.getByLabel('Đổi giao diện').click()
  await page.reload()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/problems/1')
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toBeInViewport()
})

test('EDITOR-01 · Con trỏ bám sát ký tự khi gõ và đổi cỡ chữ', async ({ page }) => {
  await page.goto('/problems/1')
  const editor = page.locator('.monaco-editor').first()
  await editor.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('int abcdefghijklmnopqrstuvwxyz = 123456789;')
  await page.evaluate(() => document.fonts.ready)
  async function checkCaret() {
    await expect
      .poll(
        () =>
          editor.evaluate((root) => {
            const lines = root.querySelectorAll('.view-line > span')
            const line = lines[lines.length - 1]
            const cursor = root.querySelector('.cursors-layer .cursor')!
            const range = document.createRange()
            range.selectNodeContents(line)
            const end = range.getBoundingClientRect()
            const caret = cursor.getBoundingClientRect()
            return Math.max(
              Math.abs(end.right - caret.left),
              Math.abs(end.top + end.height / 2 - caret.top - caret.height / 2),
            )
          }),
        { timeout: 2500 },
      )
      .toBeLessThan(2)
  }
  await checkCaret()
  const target = await editor
    .locator('.view-line')
    .first()
    .evaluate((line) => {
      const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      let node
      while ((node = text.nextNode())) {
        const index = node.textContent!.indexOf('xyz')
        if (index < 0) continue
        const range = document.createRange()
        range.setStart(node, index)
        range.collapse(true)
        const rect = range.getBoundingClientRect()
        return { x: rect.x, y: rect.y + rect.height / 2 }
      }
      throw Error('Missing inline target')
    })
  await page.mouse.click(target.x, target.y)
  await page.keyboard.type('TEST')
  await expect(editor.locator('.view-lines')).toContainText('uvwTESTxyz')
  await page.getByTitle('Cài đặt').click()
  await page.getByRole('slider').press('End')
  await page.keyboard.press('Escape')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' // cpp')
  await checkCaret()
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await editor.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('my_python_variable = 987654321')
  await checkCaret()
})
