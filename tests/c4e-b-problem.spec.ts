import { expect, test } from '@playwright/test'
import { initialProblem } from '../src/shared/model'

test.beforeEach(async ({ page }) => {
  const user = {
    id: 1,
    name: 'Giảng viên',
    role: 'instructor',
    status: 'ACTIVE',
  }
  const problems = ['DRAFT', 'PUBLIC'].map((status, i) => ({
    ...initialProblem,
    ownerId: 1,
    id: i + 1,
    title: 'Tổng số ' + i,
    slug: 'tong-' + i,
    status,
  }))
  await page.route('**/api/me', (route) => route.fulfill({ json: user }))
  await page.route('**/api/data', (route) =>
    route.fulfill({
      json: {
        problems,
        classes: [],
        assignments: [],
        users: [],
        jobs: [],
        ranks: [],
      },
    }),
  )
})

test('F02 mục cuối và bàn phím sau đổi kích thước', async ({ page }) => {
  await page.goto('/teacher/problems/new')
  const nav = page.getByRole('navigation', { name: 'Các phần của đề' })
  const last = nav.getByText('Mã mẫu')
  await last.press('Enter')
  await expect(last).toHaveAttribute('aria-current', 'location')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(last).toHaveAttribute('aria-current', 'location')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(nav.getByText('Thông tin')).toHaveAttribute('aria-current', 'location')
})

test('F03 F10 xem trước, giữ nội dung cũ và nhập đúng cặp', async ({ page }) => {
  await page.goto('/teacher/problems/new')
  const statement = page.getByLabel('Nội dung Markdown')
  await statement.fill('Bản gốc')
  const file = {
    name: 'de.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Nội dung mới'),
  }
  const input = page.getByLabel('Nhập tệp đề')
  await input.setInputFiles(file)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Nội dung mới')
  await page.keyboard.press('Escape')
  await expect(statement).toHaveValue('Bản gốc')
  await input.setInputFiles(file)
  await dialog.getByRole('button', { name: 'Ghi đè nội dung' }).click()
  await expect(statement).toHaveValue(/Nội dung mới/)
  await page.locator('input[type=file][multiple]').setInputFiles(
    ['out', 'in'].map((ext) => ({
      name: '01.' + ext,
      mimeType: 'text/plain',
      buffer: Buffer.from(ext === 'in' ? '3 4' : '7'),
    })),
  )
  await dialog.getByRole('button', { name: 'Áp dụng' }).click()
  await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('3 4')
  await expect(page.getByRole('textbox', { name: 'Output', exact: true })).toHaveValue('7')
})

test('F04 F07 mặc định riêng tư, lỗi giữ dữ liệu và lưu thành công về kho', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/problems', (route) => {
    expect(route.request().postDataJSON().status).toBe('PRIVATE')
    return ++attempts === 1
      ? route.fulfill({ status: 400, json: { message: 'Tên đã tồn tại' } })
      : route.fulfill({ json: { id: 3 } })
  })
  await page.goto('/teacher/problems/new')
  await expect(page.getByRole('switch', { name: 'Công khai' })).not.toBeChecked()
  await page.getByLabel('Tên đề').fill('Đề mới')
  await page.locator('#s1 textarea').first().fill('Nội dung')
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Thêm test' }).click()
    await page.getByRole('checkbox', { name: 'Input rỗng' }).nth(i).check()
    await page.getByRole('textbox', { name: 'Output', exact: true }).nth(i).fill('2')
  }
  const publish = page.getByRole('button', { name: 'Xuất bản riêng tư', exact: true })
  const accept = page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' })
  await publish.click()
  await accept.click()
  await expect(page.getByText('Tên đã tồn tại').first()).toBeVisible()
  await expect(page.getByLabel('Tên đề')).toHaveValue('Đề mới')
  await publish.click()
  await accept.click()
  await expect(page).toHaveURL(/\/teacher\/problems$/)
})

test('F05 F08 xác nhận nhân bản và chỉ xóa nháp', async ({ page }) => {
  let copies = 0
  let deletes = 0
  await page.route('**/api/problems', (route) => {
    const saved = route.request().postDataJSON()
    expect(saved).toMatchObject({
      id: 0,
      status: 'DRAFT',
      publishPublic: false,
      title: 'Tổng số 1 (bản sao)',
    })
    expect(saved.slug).toMatch(/^tong-1-\d+$/)
    copies++
    return route.fulfill({ json: { id: 3 } })
  })
  await page.route('**/api/problems/1', (route) => {
    expect(route.request().method()).toBe('DELETE')
    deletes++
    return route.fulfill({ json: { ok: true } })
  })
  await page.goto('/teacher/problems/2/edit')
  await expect(page.getByRole('switch', { name: 'Công khai' })).toBeChecked()
  const remove = page.getByRole('button', { name: 'Xóa nháp' })
  await expect(remove).toHaveCount(0)
  await page.getByRole('button', { name: 'Nhân bản' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(copies).toBe(0)
  await page.getByRole('button', { name: 'Nhân bản' }).dblclick()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page).toHaveURL(/\/teacher\/problems$/)
  expect(copies).toBe(1)
  await page.goto('/teacher/problems/1/edit')
  await remove.click()
  await page.keyboard.press('Escape')
  expect(deletes).toBe(0)
  await remove.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page).toHaveURL(/\/teacher\/problems$/)
  expect(deletes).toBe(1)
})

test('F10 không thêm quá 100 test kể cả test sẵn có', async ({ page }) => {
  await page.goto('/teacher/problems/new')
  await page.getByRole('button', { name: 'Thêm test' }).click()
  const files = Array.from({ length: 100 }, (_, i) =>
    ['in', 'out'].map((ext) => ({
      name: i + '.' + ext,
      mimeType: 'text/plain',
      buffer: Buffer.from('1'),
    })),
  ).flat()
  const picker = page.locator('input[type=file][multiple]')
  await picker.setInputFiles(files)
  await expect(page.getByText('Mỗi đề có tối đa 100 test.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Áp dụng' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveCount(1)
  await expect(picker).toHaveValue('')
})

test('F15 chấm công khai đủ tương phản ở cả hai giao diện', async ({ page }) => {
  await page.goto('/teacher/problems/new')
  const visibility = page.getByRole('switch', { name: 'Công khai' })
  for (const theme of ['sáng', 'tối']) {
    if (theme === 'tối') await page.getByLabel('Đổi giao diện').click()
    for (const state of ['riêng tư', 'công khai']) {
      const ratio = await visibility.evaluate((button) => {
        const style = getComputedStyle(button, '::before')
        const luminance = (color: string) => {
          const [r, g, b] = color
            .match(/\d+/g)!
            .slice(0, 3)
            .map((n) => {
              const value = Number(n) / 255
              return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
            })
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const dot = luminance(style.backgroundImage.match(/rgb\([^)]+\)/)![0])
        const track = luminance(style.backgroundColor)
        return (Math.max(dot, track) + 0.05) / (Math.min(dot, track) + 0.05)
      })
      expect.soft(ratio, theme + ' ' + state).toBeGreaterThanOrEqual(3)
      await visibility.click()
    }
  }
})

test('F53–55 kiểm tra tên và mã trước khi xác nhận, xóa lỗi sau khi sửa', async ({ page }) => {
  await page.goto('/teacher/problems/new')
  const publish = page.getByRole('button', { name: 'Xuất bản riêng tư', exact: true })
  await publish.click()
  await expect(page.getByRole('alert')).toContainText('tên đề')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Tên đề', { exact: true }).fill('Bài 1')
  await page.getByLabel('Mã đề', { exact: true }).fill('***')
  await publish.click()
  await expect(page.getByRole('alert')).toContainText('Mã đề')
  await page.getByLabel('Mã đề', { exact: true }).fill('bai-1')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('F56 Tab giữ ô nhập trên thanh lưu', async ({ page }) => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/teacher/problems/new')
    await page.getByLabel('Tên đề', { exact: true }).click()
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      await expect
        .poll(() =>
          page.evaluate(() => {
            const rect = document.activeElement!.getBoundingClientRect()
            return (
              rect.bottom <= document.querySelector('.footer')!.getBoundingClientRect().top && rect.top >= 0
            )
          }),
        )
        .toBe(true)
    }
  }
})

test('F69 thiếu test ẩn phải dẫn về bộ test trước khi xác nhận', async ({ page }) => {
  await page.goto('/teacher/problems/new')
  await page.getByLabel('Tên đề', { exact: true }).fill('Đề riêng')
  await page.locator('#s1 textarea').first().fill('Nội dung')
  await page.getByRole('button', { name: 'Thêm test' }).click()
  await page.getByRole('checkbox', { name: 'Input rỗng' }).check()
  await page.getByRole('textbox', { name: 'Output', exact: true }).fill('2')
  await page.getByRole('button', { name: /^Xuất bản/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('test ẩn')
  await expect(page.getByRole('button', { name: 'Thêm test' })).toBeFocused()
  await page.getByRole('button', { name: 'Thêm test' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByLabel('Tên đề', { exact: true })).toHaveValue('Đề riêng')
})
