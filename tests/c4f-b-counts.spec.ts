import { expect, test } from '@playwright/test'

test('F17 F19 tổng theo lớp, liên kết duyệt, cập nhật sau duyệt và khi trở lại', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const room = {
    id: 21,
    name: 'Cấu trúc',
    code: 'CT',
    status: 'ACTIVE',
    memberCount: 23,
    requestedCount: 1,
    invitedCount: 2,
    instructorName: 'Minh',
  }
  const classes = [
    room,
    { ...room, id: 22, name: 'Tin', requestedCount: 3 },
    { ...room, id: 23, name: 'Lớp trống', requestedCount: 0 },
    { ...room, id: 24, name: 'Đã đóng', status: 'ARCHIVED' },
  ]
  const data = { classes, users: [], jobs: [], assignments: [], problems: [], ranks: {} }
  let version = Date.now()
  await page.route('**/api/me', (r) =>
    r.fulfill({ json: { id: 7, role: 'instructor', name: 'Minh', status: 'ACTIVE' } }),
  )
  await page.route('**/api/data', (r) =>
    r.fulfill({ json: { ...data, now: ++version, requestCount: room.requestedCount + 3 } }),
  )
  await page.route('**/api/classes', (r) => r.fulfill({ json: classes }))
  await page.route('**/api/classes/21', (r) => r.fulfill({ json: { ...data, classroom: room } }))
  await page.route('**/api/classes/21/members?*', (r) => {
    const params = new URL(r.request().url()).searchParams
    const items =
      room.requestedCount && !params.get('query') && params.get('status') === 'REQUESTED'
        ? [{ studentId: 8, name: 'An', code: '008', email: 'an@example.org', status: 'REQUESTED' }]
        : []
    return r.fulfill({ json: { items, total: items.length, page: 1, pageSize: 20 } })
  })
  await page.route('**/api/classes/21/members/8/approve', (r) => {
    room.requestedCount--
    room.memberCount++
    return r.fulfill({ json: { ok: true } })
  })
  await page.goto('/teacher/classes')
  const links = page.getByRole('link', { name: /Xem yêu cầu chờ duyệt/ })
  await expect(links).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'Yêu cầu chờ duyệt · 4' })).toBeVisible()
  await links.filter({ hasText: 'Cấu trúc' }).click()
  await expect(page).toHaveURL(/21\/members\?status=REQUESTED$/)
  const badge = page
    .getByRole('navigation', { name: 'Điều hướng lớp' })
    .getByRole('link', { name: /Thành viên/ })
  const requested = page.getByRole('button', { name: 'Chờ duyệt' })
  await expect(badge).toContainText('1')
  await expect(requested).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Tìm thành viên').fill('không có')
  await expect(page.getByText('Không có sinh viên phù hợp.')).toBeVisible()
  await expect(requested).toContainText('1')
  await page.getByLabel('Tìm thành viên').clear()
  await page.getByRole('button', { name: 'Duyệt', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(requested).toContainText('0')
  await expect(badge).not.toContainText('1')
  await expect(page.getByRole('button', { name: 'Đã tham gia' })).toContainText('24')
  room.requestedCount = 5
  room.invitedCount = 7
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(badge).toContainText('5')
  await expect(requested).toContainText('5')
  const invited = page.getByRole('button', { name: 'Đã mời' })
  await expect(invited).toContainText('7')
  await invited.click()
  await page.reload()
  await expect(invited).toHaveAttribute('aria-pressed', 'true')
})
