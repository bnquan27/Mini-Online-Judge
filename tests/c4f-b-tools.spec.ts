import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'

test.beforeEach(async ({ page }) => {
  const user = { id: 1, name: 'GV', role: 'instructor', status: 'ACTIVE' }
  const data = { classes: [], problems: [], assignments: [], users: [], jobs: [], ranks: [] }
  await page.route('**/api/me', (route) => route.fulfill({ json: user }))
  await page.route('**/api/data', (route) => route.fulfill({ json: data }))
  await page.goto('/teacher/problems/new')
})

test('F22 giữ mục đã chọn bằng bàn phím khi đổi kích thước và zoom', async ({ page }) => {
  await page.setViewportSize({ width: 580, height: 1025 })
  const nav = page.getByRole('navigation', { name: 'Các phần của đề' })
  const cases = nav.getByText('Test case')
  await nav.getByText('Thông tin').click()
  await cases.press('Enter')
  await expect(page).toHaveURL(/#s2$/)
  for (const [width, height] of [[527, 932], [420, 760], [580, 1025]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await expect(cases).toHaveAttribute('aria-current', 'location', { timeout: 1200 })
    await expect(page.locator('#s2')).toBeInViewport()
  }
  await page.mouse.wheel(0, -650)
  await expect(cases).not.toHaveAttribute('aria-current', 'location')
})

test('F16 giữ mục Test case khi hai mục cuối cùng chạm đáy trang', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Các phần của đề' })
  const cases = nav.getByText('Test case')
  const code = nav.getByText('Mã mẫu')
  await page.setViewportSize({ width: 1440, height: 1080 })
  await cases.click()
  await expect(page.locator('#s2')).toBeInViewport()
  await expect(cases).toHaveAttribute('aria-current', 'location')
  await code.press('Enter')
  await expect(code).toHaveAttribute('aria-current', 'location')
  await cases.press('Enter')
  await page.setViewportSize({ width: 1280, height: 1024 })
  await page.evaluate(() => { document.body.style.zoom = '90%' })
  await expect(cases).toHaveAttribute('aria-current', 'location')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(nav.getByText('Thông tin')).toHaveAttribute('aria-current', 'location')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(code).toHaveAttribute('aria-current', 'location')
})

for (const [name, ext] of [['Word', 'docx'], ['Markdown', 'md'], ['TXT', 'txt']]) {
  test('F18 tải, chỉnh sửa và nhập lại mẫu ' + name, async ({ page }) => {
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Tải mẫu ' + name }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('mau-de-bai.' + ext)
    const bytes = await readFile(await file.path())
    const edit = (text: string) => {
      expect(text).toContain('Tổng hai số')
      return text.replace('Tổng hai số', 'Hiệu hai số')
    }
    let buffer
    if (ext === 'docx') {
      const zip = await JSZip.loadAsync(bytes)
      const path = 'word/document.xml'
      zip.file(path, edit(await zip.file(path)!.async('text')))
      buffer = await zip.generateAsync({ type: 'nodebuffer' })
    } else buffer = Buffer.from(edit(bytes.toString('utf8')))
    await page.getByLabel('Nhập tệp đề').setInputFiles({ name: file.suggestedFilename(), mimeType: '', buffer })
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Hiệu hai số')
    await dialog.getByRole('button', { name: /Áp dụng nội dung|Ghi đè nội dung/ }).click()
    await expect(page.getByLabel('Nội dung Markdown')).toHaveValue(/Hiệu hai số[\s\S]*Dữ liệu vào[\s\S]*Kết quả/)
  })
}
