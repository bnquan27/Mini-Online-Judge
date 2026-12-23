import { expect, test } from '@playwright/test'

test('Giảng viên gửi trong lớp, sinh viên đọc bằng chuông', async ({ page }) => {
  for (const role of ['teacher', 'student']) {
    await page.goto('/login')
    await page.getByLabel('Email').fill(role + '@demo.vn')
    await page.locator('[name=password]').fill(process.env.DEMO_PASSWORD || 'MiniJudge@123')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    const bell = page.locator('.noticeBell')
    await expect(bell).toBeVisible()
    if (role === 'teacher') {
      await expect(page.locator('aside').getByText('Thông báo')).toHaveCount(0)
      await page.goto('/teacher/classes/1')
      await page.getByRole('link', { name: 'Thông báo', exact: true }).click()
      await page.getByRole('button', { name: 'Tạo thông báo' }).click()
      await page.getByLabel('Tiêu đề', { exact: true }).fill('Lịch ôn tập')
      await page.getByLabel('Nội dung', { exact: true }).fill('Ôn tập vòng lặp')
      await page.getByRole('button', { name: 'Gửi thông báo' }).click()
      await expect(page.getByRole('heading', { name: 'Lịch ôn tập' })).toBeVisible()
      await expect(page.getByText(/Đã gửi đến/)).toHaveCount(0)
      await bell.click()
      await expect(page.locator('#inbox')).toContainText('Lịch ôn tập')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Đăng xuất' }).click()
      await page.waitForURL('**/login')
    } else {
      await expect(bell).toContainText('1')
      await bell.click()
      const item = page.locator('#inbox article').filter({ hasText: 'Lịch ôn tập' })
      await expect(item).toHaveClass(/unreadNotice/)
      await item.getByRole('button').click()
      await expect(item).not.toHaveClass(/unreadNotice/)
      await expect(bell).toHaveText('')
      await page.getByRole('link', { name: 'Xem tất cả thông báo' }).click()
      await page.reload()
      await expect(page.locator('section').filter({ hasText: 'Ôn tập vòng lặp' })).toContainText(
        'Đã đọc',
      )
    }
  }
})

test('Rút gọn thông báo theo số từ, giữ nguyên nội dung khi mở rộng', async ({ page }) => {
  const words = Array.from({ length: 201 }, (_, i) => 'từ' + (i + 1))
  const body = (n: number) => words.slice(0, n).join(' ').replace('từ3 ', 'từ3\n  ')
  for (const role of ['teacher', 'student']) {
    await page.goto('/login')
    await page.getByLabel('Email').fill(role + '@demo.vn')
    await page.locator('[name=password]').fill(process.env.DEMO_PASSWORD || 'MiniJudge@123')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    const bell = page.locator('.noticeBell')
    await expect(bell).toBeVisible()
    if (role === 'teacher') {
      await page.goto('/teacher/classes/1/notifications')
      for (const n of [100, 101, 200, 201]) {
        await page.getByRole('button', { name: 'Tạo thông báo' }).click()
        await page.getByLabel('Tiêu đề', { exact: true }).fill('Tin ' + n)
        await page.getByLabel('Nội dung', { exact: true }).fill(body(n))
        await page.getByRole('button', { name: 'Gửi thông báo' }).click()
        await expect(page.getByRole('heading', { name: 'Tin ' + n })).toBeVisible()
        await expect(page.getByText(/Đã gửi đến/)).toHaveCount(0)
      }
    }
    await bell.click()
    const item = (n: number) => page.locator('#inbox article').filter({ hasText: 'Tin ' + n })
    for (const n of [100, 101, 200, 201]) {
      await expect(item(n).locator('span')).toHaveText(/từ100(\.\.\.)?$/)
      expect((await item(n).locator('span').innerText()).endsWith('...')).toBe(n > 100)
    }
    await item(201).getByRole('link', { name: 'Xem trong lớp' }).click()
    await expect(page.locator('#inbox')).toBeHidden()
    const card = (n: number) => page.locator('section.panel').filter({ hasText: 'Tin ' + n })
    await expect(card(200).getByText('Xem thêm')).toHaveCount(0)
    await expect(card(201).locator('p').first()).toHaveText(/từ200\.\.\.$/)
    await card(201).getByRole('button', { name: 'Xem thêm' }).click()
    expect((await card(201).locator('p').first().textContent())?.endsWith(body(201))).toBe(true)
    await card(201).getByRole('button', { name: 'Thu gọn' }).click()
    await expect(card(201)).not.toContainText('từ201')
    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await page.waitForURL('**/login')
  }
})
