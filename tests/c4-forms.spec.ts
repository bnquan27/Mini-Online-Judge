import { expect, test } from '@playwright/test'
import { initialProblem } from '../src/shared/model'

test.beforeEach(async ({ page }) => {
  const user = { id: 1, name: 'Giảng viên', role: 'instructor', status: 'ACTIVE' }
  const classroom = { id: 1, name: 'Lập trình', code: 'LT', status: 'ACTIVE' }
  const problems = Array.from({ length: 303 }, (_, i) => ({
    ...initialProblem, slug:'lc-'+i,
    id: i + 1,
    title: 'LC ' + (1874 + i) + ' ' + 'x'.repeat(60),
    ownerId: user.id,
    status: 'PUBLIC',
    statement: 'Nhân đôi đầu vào',
    classIds: [1],
    tests: [1, 2].map((weight) => ({ weight, input: '3', expected: '6', sample: weight === 1 })),
  }))
  const data = { classroom, classes: [classroom], problems, assignments: [], users: [], jobs: [], ranks: [] }
  await page.route('**/api/me', (route) => route.fulfill({ json: user }))
  await page.route('**/api/data', (route) => route.fulfill({ json: data }))
  await page.route('**/api/classes/1', (route) => route.fulfill({ json: data }))
})

test('F72 đặt liên kết đề vừa lưu vào vùng nhìn trên điện thoại', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 670 })
  await page.route('**/api/problems', (r) => r.fulfill({ json: { id: 1 } }))
  await page.goto('/teacher/problems/1/edit')
  await page.locator('#s2').scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  const link = page.getByRole('link', { name: /Mở đề #1 / })
  await expect(link).toBeInViewport()
  await expect(link).toBeFocused()
})

test('F71 giữ trang và vị trí khi quay về từ đề', async ({ page }) => {
  await page.goto('/teacher/problems?q=LC&page=2')
  const link = page.locator('.problemGrid tbody a').last()
  await link.scrollIntoViewIfNeeded()
  const scroll = await page.evaluate(() => window.scrollY)
  expect(scroll).toBeGreaterThan(0)
  await link.click()
  await page.getByRole('navigation', { name: 'Đường dẫn' }).getByRole('link', { name: 'Ngân hàng đề' }).click()
  await expect(page).toHaveURL(/problems\?q=LC&page=2$/)
  await expect(link).toContainText('LC 1897')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll)
})

test('C04 saves the title without changing visibility', async ({ page }) => {
  await page.route('**/api/problems', (route) => route.fulfill({ json: { id: 1 } }))
  await page.goto('/teacher/problems/1/edit')
  await page.getByLabel('Tên đề').fill('Tên mới')
  let saves = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/api/problems')) saves++
  })
  const visibility = page.getByRole('switch', { name: 'Công khai' })
  await expect(visibility).toBeChecked()
  await visibility.click()
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await visibility.click()
  expect(saves).toBe(0)
  const request = page.waitForRequest('**/api/problems')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  expect((await request).postDataJSON()).toMatchObject({ title: 'Tên mới', status: 'PUBLIC' })
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('C12 switches to Java and preserves code', async ({ page }) => {
  await page.goto('/teacher/problems/1/edit')
  const picker = page.locator('#s3 select')
  await picker.selectOption('java')
  await page.getByLabel(/Mã mẫu Java /).fill('class Main {}')
  await picker.selectOption('cpp')
  await expect(picker.locator('[value="java"]')).toContainText('đã nhập')
  await picker.selectOption('java')
  await expect(page.locator('#s3 textarea')).toHaveValue('class Main {}')
})

test('C23 groups each test with its delete control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/teacher/problems/1/edit')
  const second = page.getByRole('group', { name: 'Test 2' })
  await second.getByRole('button', { name: 'Xóa test' }).click()
  await expect(page.getByLabel('Trọng số', { exact: true })).toHaveValue('1')
})

for (const width of [384, 390]) {
  test('C18 paginates and keeps selections at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/teacher/classes/1/assignments/new')
    const filter = page.getByPlaceholder('Tìm đề đã xuất bản')
    await expect(filter).toBeVisible()
    await expect(page.locator('.problemChoices button')).toHaveCount(10)
    await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
    await expect(page.locator('.problemChoices button').first()).toContainText('LC 1884')
    await filter.fill('2176')
    await page.getByRole('button', { name: /LC 2176/ }).click()
    await filter.fill('1874')
    await expect(page.locator('b.grow')).toContainText('LC 2176')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

for (const [path, create, label] of [
  ['/teacher/problems', 'Tạo đề', 'Tên đề'],
  ['/teacher/classes/1/assignments', 'Tạo bài thực hành', 'Tên bài thực hành'],
]) {
  test('N01 giữ bản nháp khi hủy Back và Forward · ' + label, async ({ page }) => {
    await page.route('**/api/classes', (r) => r.fulfill({ json: [] }))
    await page.goto(path)
    await page.getByRole('link', { name: create, exact: true }).click()
    const input = page.getByLabel(label, { exact: true })
    await expect(input).toBeVisible()
    const editUrl = page.url()
    await page.locator('aside nav a').first().click()
    await expect(page).toHaveURL(/dashboard$/)
    await page.goBack()
    await input.fill('Nội dung chưa lưu')
    const dialog = page.getByRole('dialog')
    for (const direction of ['back', 'forward']) {
      await page.evaluate((key) => (key === 'back' ? history.back() : history.forward()), direction)
      await expect(dialog).toContainText('Bỏ thay đổi chưa lưu?')
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(page).toHaveURL(editUrl)
      await expect(input).toHaveValue('Nội dung chưa lưu')
    }
    await page.evaluate(() => history.back())
    await dialog.getByRole('button', { name: 'Bỏ thay đổi' }).click()
    await expect(page).toHaveURL(new URL(path, editUrl).href)
    await page.goForward()
    await expect(input).toHaveValue('')
  })
}

for (const width of [390, 1366])
  test('F01 F06 đường dẫn bảo vệ đề chưa lưu ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/teacher/problems/new')
    const title = page.getByLabel('Tên đề', { exact: true })
    await title.fill('Bản nháp')
    const parent = page
      .getByRole('navigation', { name: 'Đường dẫn' })
      .getByRole('link', { name: 'Ngân hàng đề' })
    await parent.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Bỏ thay đổi chưa lưu?')
    await page.keyboard.press('Escape')
    await expect(parent).toBeFocused()
    await expect(title).toHaveValue('Bản nháp')
    await parent.click()
    await dialog.getByRole('button', { name: 'Bỏ thay đổi' }).click()
    await expect(page).toHaveURL(/teacher\/problems$/)
  })

for (const [width, height] of [
  [580, 1025],
  [1366, 768],
])
  test('F14 nhấn đúp xác nhận không mở nhầm đề phía dưới ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })
    let copies = 0
    await page.route('**/api/problems', (route) => {
      copies++
      return route.fulfill({ json: { id: 304 } })
    })
    await page.goto('/teacher/problems/1/edit')
    await page.getByRole('button', { name: 'Nhân bản' }).click()
    const accept = page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' })
    await expect(accept).toBeVisible()
    await accept.click({ trial: true })
    const box = (await accept.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.click(x, y)
    await page.locator('.problemGrid tbody tr').first().waitFor()
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('tr'), [x, y])).toBe(
      true,
    )
    await page.mouse.down({ clickCount: 2 })
    await page.mouse.up({ clickCount: 2 })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(copies).toBe(1)
    expect(new URL(page.url()).pathname).toBe('/teacher/problems')
    await page.getByRole('link', { name: 'Tạo đề', exact: true }).click()
    await expect(page).toHaveURL(/problems\/new$/)
  })

for (const action of ['click', 'Enter']) {
  test('F14 cho phép thao tác tiếp theo bằng ' + action, async ({ page }) => {
    await page.route('**/api/problems', (route) => route.fulfill({ json: { id: 304 } }))
    await page.goto('/teacher/problems/1/edit')
    await page.getByRole('button', { name: 'Nhân bản' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click()
    const create = page.getByRole('link', { name: 'Tạo đề', exact: true })
    if (action === 'click') await create.click()
    else await create.press('Enter')
    await expect(page).toHaveURL(/problems\/new$/)
  })
}
