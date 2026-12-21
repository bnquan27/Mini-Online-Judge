import { randomUUID } from 'node:crypto'
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'

const { Workbook } = ExcelJS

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

async function pending(page: Page, baseURL: string, account: ReturnType<typeof student>) {
  await expect(
    await post(page.request, baseURL, 'auth/register', {
      ...account,
      password,
    }),
  ).toBeOK()
  return (await page.request.get('/api/me')).json()
}

function row(page: Page, code: string) {
  return page.getByRole('row').filter({ has: page.getByRole('cell', { name: code, exact: true }) })
}

async function details(page: Page, code: string) {
  await page.getByRole('searchbox').fill(code)
  await row(page, code).getByRole('button', { name: 'Chi tiết' }).click()
  return page.getByRole('dialog', { name: 'Thông tin sinh viên' })
}

async function confirmAction(page: Page, name: string) {
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name, exact: true }).click()
}

async function temporaryPassword(page: Page, code: string) {
  const dialog = page.getByRole('dialog', {
    name: 'Mật khẩu tạm · chỉ hiện một lần',
  })
  await expect(dialog.locator('pre')).toContainText(`${code} · `)
  const secret = (await dialog.locator('pre').innerText()).split(' · ')[1]
  expect(secret.length).toBeGreaterThanOrEqual(8)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  return secret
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

test('AUTH-01 validates registration and keeps a pending account on its status page', async ({
  page,
}) => {
  const account = student()
  await register(page, account)
  const repeat = page.getByLabel('Xác nhận mật khẩu')
  const submit = page.getByRole('button', { name: 'Đăng ký', exact: true })
  let registrations = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/auth/register')
      registrations++
  })
  await repeat.fill(changedPassword)
  await submit.click()
  expect(await repeat.evaluate((input: HTMLInputElement) => input.validationMessage)).toBe(
    'Mật khẩu chưa khớp.',
  )
  await expect(page.getByLabel('Mã số sinh viên')).toHaveValue(account.code)
  await expect(page.getByLabel('Họ và tên')).toHaveValue(account.name)
  await expect(page.getByLabel('Email')).toHaveValue(account.email)
  expect(registrations).toBe(0)
  await repeat.fill(password)
  await submit.dblclick()
  await expect(page.getByRole('heading', { name: 'Chờ duyệt' })).toBeVisible()
  expect(registrations).toBe(1)
  await page.goto('/problems')
  await expect(page).toHaveURL(/\/account\/status$/)
  expect((await page.request.get('/api/data')).status()).toBe(403)
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({
    ...account,
    status: 'PENDING',
    role: 'student',
  })
})

test('AUTH-01 registration assigns the student role and pending login preserves restrictions', async ({
  page,
  baseURL,
}) => {
  const account = student()
  await expect(
    await post(page.request, baseURL!, 'auth/register', {
      ...account,
      password,
      role: 'instructor',
    }),
  ).toBeOK()
  await expect(await post(page.request, baseURL!, 'auth/logout', {})).toBeOK()
  await login(page, account.email)
  await expect(page.getByRole('heading', { name: 'Chờ duyệt' })).toBeVisible()
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({
    role: 'student',
    status: 'PENDING',
  })
  expect(
    (
      await post(page.request, baseURL!, 'users', {
        ...account,
        id: 0,
        action: 'create',
      })
    ).status(),
  ).toBe(403)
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
    await expect(instructor.getByRole('link', { name: 'Sinh viên', exact: true })).toBeVisible()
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

test('USER-01 searches by student ID and name, filters status, and approves the open request', async ({
  page,
  teacher,
  baseURL,
}) => {
  const account = student()
  await pending(page, baseURL!, account)
  await teacher.goto('/teacher/students')
  const search = teacher.getByRole('searchbox')
  await search.fill(account.code)
  await expect(row(teacher, account.code)).toContainText('Chờ duyệt')
  await search.fill(account.name)
  await expect(row(teacher, account.code)).toBeVisible()
  const filter = teacher.getByRole('combobox')
  await filter.selectOption('ACTIVE')
  await expect(row(teacher, account.code)).toHaveCount(0)
  await filter.selectOption('PENDING')
  const dialog = await details(teacher, account.code)
  await expect(dialog.getByLabel('Email')).toHaveValue(account.email)
  await confirmAction(teacher, 'Duyệt')
  await expect(dialog).toHaveCount(0)
  await filter.selectOption('ACTIVE')
  await expect(row(teacher, account.code)).toContainText('Hoạt động')
  await page.goto('/dashboard')
  await expect(
    page.getByRole('navigation').getByRole('link', { name: 'Ngân hàng đề', exact: true }),
  ).toBeVisible()
})

test('USER-01 creates and edits a student while displaying the temporary password once', async ({
  teacher,
}) => {
  const account = student()
  await teacher.goto('/teacher/students')
  await teacher.getByRole('button', { name: 'Thêm sinh viên' }).click()
  const form = teacher.getByRole('dialog', { name: 'Thêm sinh viên' })
  await form.getByLabel('MSSV').fill(account.code)
  await form.getByLabel('Họ tên').fill(account.name)
  await form.getByLabel('Email').fill(account.email)
  await confirmAction(teacher, 'Lưu')
  const secret = await temporaryPassword(teacher, account.code)
  const dialog = await details(teacher, account.code)
  const updated = student()
  await dialog.getByLabel('MSSV').fill(updated.code)
  await dialog.getByLabel('Họ tên').fill(updated.name)
  await dialog.getByLabel('Email').fill(updated.email)
  await dialog.getByRole('button', { name: 'Lưu' }).click()
  await expect(dialog).toHaveCount(0)
  await teacher.reload()
  await teacher.getByRole('searchbox').fill(updated.code)
  await expect(row(teacher, updated.code)).toContainText(updated.name)
  await expect(row(teacher, updated.code)).toContainText(updated.email)
  await expect(teacher.getByText(secret, { exact: false })).toHaveCount(0)
})

test('USER-01 rejects with a reason and PROFILE-01 resubmits corrected contact information', async ({
  page,
  teacher,
  baseURL,
}) => {
  const account = student()
  await pending(page, baseURL!, account)
  await teacher.goto('/teacher/students')
  const dialog = await details(teacher, account.code)
  const reason = 'Vui lòng sửa họ tên và email.'
  await dialog.getByLabel('Lý do từ chối').fill(reason)
  await confirmAction(teacher, 'Từ chối')
  await expect(row(teacher, account.code)).toContainText('Từ chối')
  await page.goto('/account/status')
  await expect(page.getByRole('heading', { name: 'Từ chối' })).toBeVisible()
  await expect(page.getByText(reason)).toBeVisible()
  expect((await page.request.get('/api/data')).status()).toBe(403)
  await expect(page.getByLabel('Mã số sinh viên')).toHaveAttribute('readonly', '')
  const corrected = student()
  await page.getByLabel('Email').fill(corrected.email)
  await page.getByLabel('Họ và tên').fill(corrected.name)
  await page.getByRole('button', { name: 'Gửi lại yêu cầu' }).click()
  await expect(page.getByRole('heading', { name: 'Chờ duyệt' })).toBeVisible()
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({
    status: 'PENDING',
    email: corrected.email,
    name: corrected.name,
    code: account.code,
  })
})

test('USER-01 locking revokes active sessions while unlocking preserves submission history', async ({
  page,
  teacher,
  baseURL,
}) => {
  const account = student()
  const user = await pending(page, baseURL!, account)
  await expect(
    await post(teacher.request, baseURL!, 'users', {
      ...user,
      action: 'approve',
    }),
  ).toBeOK()
  const submission = await post(page.request, baseURL!, 'problems/1/submissions', {
    source: 'print(5)',
    language: 'py',
    request: randomUUID(),
  })
  expect(submission.status()).toBe(202)
  const { id } = await submission.json()
  await teacher.goto('/teacher/students')
  await details(teacher, account.code)
  await confirmAction(teacher, 'Khóa')
  await expect(row(teacher, account.code)).toContainText('Đã khóa')
  expect((await page.request.get('/api/data')).status()).toBe(401)
  await login(page, account.email)
  await expect(page.getByText('Tài khoản đã khóa. Hãy liên hệ giảng viên.')).toBeVisible()
  await details(teacher, account.code)
  await confirmAction(teacher, 'Mở khóa')
  await expect(row(teacher, account.code)).toContainText('Hoạt động')
  expect((await page.request.get('/api/data')).status()).toBe(401)
  await login(page, account.email)
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(await page.request.get(`/api/submissions/${id}`)).toBeOK()
})

test('AUTH-02 and USER-01 reset all sessions and require a temporary password change', async ({
  page,
  teacher,
  playwright,
  baseURL,
}) => {
  const account = student()
  const user = await pending(page, baseURL!, account)
  await expect(
    await post(teacher.request, baseURL!, 'users', {
      ...user,
      action: 'approve',
    }),
  ).toBeOK()
  const other = await playwright.request.newContext({ baseURL })
  try {
    await expect(
      await post(other, baseURL!, 'auth/login', {
        email: account.email,
        password,
      }),
    ).toBeOK()
    await teacher.goto('/teacher/students')
    await details(teacher, account.code)
    await confirmAction(teacher, 'Đặt lại mật khẩu')
    const secret = await temporaryPassword(teacher, account.code)
    for (const client of [page.request, other]) {
      expect((await client.get('/api/data')).status()).toBe(401)
    }
    await login(page, account.email, secret)
    await expect(page).toHaveURL(/\/change-password$/)
    expect((await page.request.get('/api/data')).status()).toBe(403)
    await page.getByLabel('Mật khẩu hiện tại').fill(secret)
    await page.getByLabel('Mật khẩu mới').fill(changedPassword)
    await page.getByLabel('Xác nhận mật khẩu').fill(changedPassword)
    await page.getByRole('button', { name: 'Đổi mật khẩu' }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect((await page.request.get('/api/me')).status()).toBe(401)
    await login(page, account.email, changedPassword)
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(await page.request.get('/api/data')).toBeOK()
  } finally {
    await other.dispose()
  }
})

test('USER-02 downloads a workbook template with student ID kept as text', async ({ teacher }) => {
  await teacher.goto('/teacher/students')
  const [download] = await Promise.all([
    teacher.waitForEvent('download'),
    teacher.getByRole('button', { name: 'Tải mẫu' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('sinh-vien.xlsx')
  const workbook = new Workbook()
  await workbook.xlsx.readFile(await download.path())
  const [sheet] = workbook.worksheets
  expect(sheet.getRow(1).values).toEqual([, 'MSSV', 'Họ tên', 'Email'])
  expect(sheet.getColumn(1).numFmt).toBe('@')
})

test('USER-02 previews and imports valid rows without overwriting a pending account', async ({
  page,
  teacher,
  baseURL,
}) => {
  const existing = student()
  await pending(page, baseURL!, existing)
  const valid = student()
  const invalid = student()
  const workbook = new Workbook()
  const sheet = workbook.addWorksheet('Sinh viên')
  sheet.addRows([
    ['MSSV', 'Họ tên', 'Email'],
    [valid.code, valid.name, valid.email],
    [invalid.code, invalid.name, 'invalid-email'],
    [existing.code, 'Tên khác', student().email],
  ])
  await teacher.goto('/teacher/students')
  await teacher.locator('input[type=file]').setInputFiles({
    name: 'students.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
  })
  const preview = teacher.getByRole('dialog', { name: 'Xem trước' })
  await expect(preview.getByText(new RegExp(`${valid.code}.*Hợp lệ`))).toBeVisible()
  await expect(preview.getByText(new RegExp(`${invalid.code}.*Kiểm tra dữ liệu`))).toBeVisible()
  await expect(preview.getByText(new RegExp(`${existing.code}.*Trùng MSSV hoặc email`))).toBeVisible()
  await confirmAction(teacher, 'Tạo các dòng hợp lệ')
  await temporaryPassword(teacher, valid.code)
  const search = teacher.getByRole('searchbox')
  await search.fill(valid.code)
  await expect(row(teacher, valid.code)).toContainText('Hoạt động')
  await search.fill(invalid.code)
  await expect(teacher.getByText('Không có kết quả phù hợp.')).toBeVisible()
  await search.fill(existing.code)
  await expect(row(teacher, existing.code)).toContainText('Chờ duyệt')
  await expect(row(teacher, existing.code)).toContainText(existing.email)
})

test('USER-02 bulk approves only the selected pending accounts', async ({ page, teacher, baseURL }) => {
  const first = student()
  const second = student()
  const remaining = student()
  for (const account of [first, second, remaining]) await pending(page, baseURL!, account)
  await teacher.goto('/teacher/students')
  const search = teacher.getByRole('searchbox')
  for (const account of [first, second]) {
    await search.fill(account.code)
    await teacher.getByRole('checkbox', { name: `Chọn ${account.name}` }).check()
  }
  await confirmAction(teacher, 'Duyệt 2 yêu cầu')
  for (const account of [first, second]) {
    await search.fill(account.code)
    await expect(row(teacher, account.code)).toContainText('Hoạt động')
  }
  await search.fill(remaining.code)
  await expect(row(teacher, remaining.code)).toContainText('Chờ duyệt')
})

test('USER-02 rechecks uniqueness when an Excel row conflicts after preview', async ({
  page,
  teacher,
  baseURL,
}) => {
  const staged = student()
  const next = student()
  const workbook = new Workbook()
  workbook.addWorksheet('Sinh viên').addRows([
    ['MSSV', 'Họ tên', 'Email'],
    [staged.code, staged.name, staged.email],
    [next.code, next.name, next.email],
  ])
  await teacher.goto('/teacher/students')
  await teacher.locator('input[type=file]').setInputFiles({
    name: 'students.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
  })
  const preview = teacher.getByRole('dialog', { name: 'Xem trước' })
  await expect(preview.getByText(new RegExp(`${staged.code}.*Hợp lệ`))).toBeVisible()
  const existing = { ...student(), code: staged.code }
  const user = await pending(page, baseURL!, existing)
  await confirmAction(teacher, 'Tạo các dòng hợp lệ')
  await temporaryPassword(teacher, next.code)
  await expect(preview.getByText(/Trùng mã|Trùng MSSV/).first()).toBeVisible()
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({
    ...existing,
    id: user.id,
    status: 'PENDING',
  })
})

test('PROFILE-01 updates contact email and preserves approved account identity', async ({
  page,
  teacher,
  baseURL,
}) => {
  const account = student()
  const user = await pending(page, baseURL!, account)
  await expect(
    await post(teacher.request, baseURL!, 'users', {
      ...user,
      action: 'approve',
    }),
  ).toBeOK()
  await page.goto('/dashboard')
  const identity = page.getByRole('link', { name: new RegExp(account.name) })
  await expect(identity).toContainText(account.code)
  await expect(identity.locator('i')).toHaveText(account.name.split(' ').at(-1)![0])
  await identity.click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('navigation')).toBeVisible()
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
  ).toBeOK()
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
  const user = await pending(page, baseURL!, account)
  await expect(
    await post(teacher.request, baseURL!, 'users', {
      ...user,
      action: 'approve',
    }),
  ).toBeOK()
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
  await expect(teacher.getByRole('navigation')).toBeVisible()
  await expect(teacher.getByLabel('Thông tin tài khoản')).toContainText('Giảng viên')
  await expect(teacher.getByLabel('Thông tin tài khoản')).toContainText('Mã giảng viên')
})
