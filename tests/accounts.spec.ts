import { randomUUID } from 'node:crypto'
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'
const password = 'Password1!'
const changedPassword = 'Password2!'
const teacherEmail = 'teacher@demo.vn'
const demoPassword = 'MiniJudge@123'

function student() {
  const suffix = randomUUID().slice(0, 12)
  return {
    code: `e2e-${suffix}`,
    name: `Sinh viên ${suffix}`,
    email: `${suffix}@example.org`,
  }
}

function post(client: APIRequestContext, baseURL: string, path: string, data: object) {
  return client.post(`/api/${path}`, {
    headers: { Origin: new URL(baseURL).origin },
    data,
  })
}

async function login(page: Page, email: string, secret = password) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.locator('[name=password]').fill(secret)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
}

async function register(page: Page, account: ReturnType<typeof student>) {
  await page.goto('/register')
  await page.getByLabel('Mã số sinh viên').fill(account.code)
  await page.getByLabel('Họ và tên').fill(account.name)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
  await page.getByLabel('Xác nhận mật khẩu').fill(password)
}

async function activate(page: Page, baseURL: string, account: ReturnType<typeof student>) {
  await expect(
    await post(page.request, baseURL, 'auth/register', {
      ...account,
      role: 'student',
      password,
    }),
  ).toBeOK()
  return (await page.request.get('/api/me')).json()
}

const test = base.extend<
  { teacher: Page },
  { instructorState: Awaited<ReturnType<APIRequestContext['storageState']>> }
>({
  instructorState: [
    async ({ playwright }, use, workerInfo) => {
      const baseURL = workerInfo.project.use.baseURL!
      const client = await playwright.request.newContext({ baseURL })
      try {
        await expect(
          await post(client, baseURL, 'auth/login', {
            email: teacherEmail,
            password: demoPassword,
          }),
        ).toBeOK()
        await use(await client.storageState())
      } finally {
        await client.dispose()
      }
    },
    { scope: 'worker' },
  ],
  teacher: async ({ browser, baseURL, instructorState }, use) => {
    const context = await browser.newContext({
      baseURL,
      storageState: instructorState,
    })
    try {
      await use(await context.newPage())
    } finally {
      await context.close()
    }
  },
})

test('AUTH-01 points to duplicate registration fields and keeps other values', async ({ page }) => {
  const account = student()
  await register(page, { ...account, code: '00123' })
  const submit = page.getByRole('button', { name: 'Đăng ký', exact: true })
  const code = page.getByLabel('Mã số sinh viên')
  const email = page.getByLabel('Email')
  await submit.click()
  await expect(code).toHaveAccessibleDescription('Mã số sinh viên đã được sử dụng.')
  await expect(email).toHaveValue(account.email)
  await code.fill(account.code)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await email.fill('student@demo.vn')
  await submit.click()
  await expect(email).toHaveAccessibleDescription('Email đã được sử dụng.')
  await expect(code).toHaveValue(account.code)
  await expect(page.getByLabel('Họ và tên')).toHaveValue(account.name)
})

for (const role of ['student', 'instructor'])
  test(`AUTH-01 ${role} can log in immediately without class membership`, async ({ page }) => {
    const account = student()
    await register(page, account)
    if (role === 'instructor') await page.getByLabel('Vai trò').selectOption(role)
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click()
    await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible()
    expect(await (await page.request.get('/api/me')).json()).toMatchObject({
      role,
      status: 'ACTIVE',
      code: role === 'student' ? account.code : null,
    })
    expect(await (await page.request.get('/api/data')).json()).toMatchObject({
      classes: [],
      assignments: [],
      users: [],
    })
  })

test('AUTH-02 toggles password visibility, routes by role and restores sessions on reload', async ({
  page,
  browser,
  baseURL,
}) => {
  const other = await browser.newContext({ baseURL })
  try {
    await page.goto('/login')
    const field = page.locator('[name=password]')
    const toggle = page.getByRole('button', { name: 'Hiện hoặc ẩn mật khẩu' })
    await field.fill(demoPassword)
    await expect(field).toHaveAttribute('type', 'password')
    await toggle.click()
    await expect(field).toHaveAttribute('type', 'text')
    await expect(field).toHaveValue(demoPassword)
    await toggle.click()
    await expect(field).toHaveAttribute('type', 'password')
    await login(page, 'student@demo.vn', demoPassword)
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole('link', { name: 'Sinh viên', exact: true })).toHaveCount(0)
    const instructor = await other.newPage()
    await login(instructor, teacherEmail, demoPassword)
    await expect(instructor).toHaveURL(/\/teacher\/dashboard$/)
    const classes = instructor.getByRole('link', { name: 'Lớp của tôi', exact: true })
    await expect(classes).toBeVisible()
    await expect(classes).toHaveAttribute('href', '/teacher/classes')
    await expect(instructor.locator('a[href="/teacher/students"]')).toHaveCount(0)
    for (const participant of [page, instructor]) {
      await participant.reload()
      await expect(participant.getByRole('button', { name: 'Đăng xuất' })).toBeVisible()
    }
  } finally {
    await other.close()
  }
})

test('AUTH-02 logout invalidates the authenticated session and redirects protected navigation', async ({
  page,
}) => {
  await login(page, 'student@demo.vn', demoPassword)
  await expect(page).toHaveURL(/\/dashboard$/)
  const session = (await page.context().cookies()).find((cookie) => cookie.name === 'sid')!
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(
    (
      await page.request.get('/api/data', {
        headers: { Cookie: `sid=${session.value}` },
      })
    ).status(),
  ).toBe(401)
  await page.goto('/problems')
  await expect(page).toHaveURL(/\/login$/)
})

test('PROFILE-01 updates contact email and preserves approved account identity', async ({
  page,
  teacher,
  baseURL,
}) => {
  const account = student()
  const user = await activate(page, baseURL!, account)
  await page.goto('/dashboard')
  const identity = page.getByRole('link', { name: new RegExp(account.name) })
  await expect(identity).toContainText(account.code)
  await expect(identity.locator('i')).toHaveText(account.name.split(' ').at(-1)![0])
  await identity.click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeVisible()
  const card = page.getByLabel('Thông tin tài khoản')
  await expect(card).toContainText(account.code)
  await expect(card).toContainText(account.name)
  await expect(card).toContainText('Hoạt động')
  const updated = student()
  await page.getByLabel('Email').fill(updated.email)
  await expect(page.getByRole('button', { name: 'Hoàn tác' })).toBeVisible()
  await page.getByRole('button', { name: 'Lưu hồ sơ' }).click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('status')).toContainText('Đã cập nhật thông tin hồ sơ.')
  await expect(card).toContainText(updated.email)
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({ email: updated.email })
  await expect(
    await post(page.request, baseURL!, 'profile', {
      ...updated,
      role: 'instructor',
      status: 'LOCKED',
    }),
  ).not.toBeOK()
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({
    code: account.code,
    name: account.name,
    email: updated.email,
    role: 'student',
    status: 'ACTIVE',
  })
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByLabel('Email')).toHaveValue(updated.email)
})

test('PROFILE-01 changes password directly on the profile page and renders instructor profile in shell', async ({
  page,
  teacher,
  baseURL,
}) => {
  const account = student()
  const user = await activate(page, baseURL!, account)
  await page.goto('/profile')
  await page.getByLabel('Mật khẩu hiện tại').fill(password)
  await page.getByLabel('Mật khẩu mới').fill(changedPassword)
  const repeat = page.getByLabel('Xác nhận mật khẩu')
  await repeat.fill('Mismatch99!')
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click()
  expect(await repeat.evaluate((input: HTMLInputElement) => input.validationMessage)).toBe(
    'Mật khẩu chưa khớp.',
  )
  await repeat.fill(changedPassword)
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect((await page.request.get('/api/me')).status()).toBe(401)
  await login(page, account.email, changedPassword)
  await expect(page).toHaveURL(/\/dashboard$/)
  await teacher.goto('/profile')
  await expect(teacher.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible()
  await expect(teacher.getByLabel('Thông tin tài khoản')).toContainText('Giảng viên')
  await expect(teacher.getByLabel('Thông tin tài khoản')).toContainText('Mã giảng viên')
})
