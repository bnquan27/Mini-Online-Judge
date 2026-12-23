import { test, expect, type Page } from '@playwright/test'
const origin = process.env.ORIGIN || 'http://localhost:3010'
test.beforeAll(async ({ request }) => {
  const result = await request.post('/api/completions', {
    headers: { origin },
    data: {},
  })
  expect(result.status()).toBe(401)
})
let cookies: import('@playwright/test').Cookie[]
test.beforeAll(async ({ request }) => {
  const response = await request.post('/api/auth/login', {
    headers: { origin },
    data: {
      email: 'student@demo.vn',
      password: process.env.DEMO_PASSWORD || 'MiniJudge@123',
    },
  })
  await expect(response).toBeOK()
  cookies = (await request.storageState()).cookies
})
test.beforeEach(async ({ page }) => {
  await page.context().addCookies(cookies)
})
async function openProblem(page: Page) {
  const { problems } = await (await page.request.get('/api/data')).json()
  await page.goto('/problems/' + problems.find((p: { slug: string }) => p.slug === 'two-sum').id)
  await expect(page.locator('.view-lines').first()).toBeVisible()
}
async function toggle(page: Page, name: string) {
  await page.getByTitle('Cài đặt').click()
  await page.getByLabel(name).click()
  await page.keyboard.press('Escape')
}
async function write(page: Page, text: string) {
  await page.locator('.view-lines').first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(text)
}
for (const [key, expected] of [
  ['o', ['first', 'new', 'last']],
  ['Shift+KeyO', ['new', 'first', 'last']],
  ['Shift+KeyA', ['firstnew', 'last']],
  ['Shift+KeyI', ['newfirst', 'last']],
] as const) {
  test('Vim · ' + key + ' nhập đúng dòng', async ({ page }) => {
    await openProblem(page)
    await write(page, 'first\nlast')
    await toggle(page, 'Chế độ Vim')
    await page.locator('.view-lines').first().click()
    await page.keyboard.type('gg0')
    await page.keyboard.press(key)
    await expect(page.locator('.vimStatus')).toContainText(/insert/i)
    await page.keyboard.type('new')
    await page.keyboard.press('Escape')
    await expect(page.locator('.view-line')).toHaveText([...expected], {
      timeout: 2000,
    })
  })
}
test('Vim · O mở dòng phía trên ở giữa tệp và o mở dòng cuối', async ({ page }) => {
  await openProblem(page)
  await write(page, 'first\nlast')
  await toggle(page, 'Chế độ Vim')
  await page.locator('.view-lines').first().click()
  await page.keyboard.type('gg0j')
  await page.keyboard.press('Shift+KeyO')
  await page.keyboard.type('middle')
  await page.keyboard.press('Escape')
  await page.keyboard.type('Go')
  await page.keyboard.type('end')
  await page.keyboard.press('Escape')
  await expect(page.locator('.view-line')).toHaveText(['first', 'middle', 'last', 'end'])
})
test('Vim · di chuyển, xóa từ, nhập, chọn, lưu lựa chọn và tắt', async ({ page }) => {
  await openProblem(page)
  await write(page, 'one two three')
  await toggle(page, 'Chế độ Vim')
  const bar = page.locator('.vimStatus')
  await expect(bar).toContainText(/normal/i)
  await page.locator('.view-lines').first().click()
  await page.keyboard.type('0wdw')
  await expect(page.locator('.view-line').first()).toHaveText('one three')
  await page.keyboard.press('i')
  await expect(bar).toContainText(/insert/i)
  await page.keyboard.type('new ')
  await page.keyboard.press('Escape')
  await page.keyboard.press('v')
  await expect(bar).toContainText(/visual/i)
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(bar).toContainText(/normal/i)
  await expect(page.locator('.view-line').first()).toHaveText('one new three')
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await expect(bar).toContainText(/normal/i)
  await toggle(page, 'Chế độ Vim')
  await expect(bar).toHaveCount(0)
  await write(page, 'hello')
  await page.keyboard.type('jk')
  await expect(page.locator('.view-line').first()).toHaveText('hellojk')
})
for (const [lang, server, source, member] of [
  ['cpp', 'clangd', '#include <vector>\nvoid f(std::vector<int>& nums) { nums', 'push_back'],
  ['c', 'clangd', 'struct Point { int coordinate; }; void f(struct Point nums){ nums', 'coordinate'],
  ['rs', 'rust-analyzer', 'fn main(){ let nums = String::new(); nums', 'push_str'],
  ['go', 'gopls', 'package main\nimport "bytes"\nfunc main(){ var nums bytes.Buffer; nums', 'WriteString'],
  ['java', 'Eclipse JDT LS', 'class Main { void f(String nums){ nums', 'substring'],
  ['cs', 'csharp-ls', 'class MainClass { void F(string nums){ nums', 'Substring'],
  ['js', 'typescript-language-server', 'const nums = [1]; nums', 'slice'],
  ['ts', 'typescript-language-server', 'const nums: number[] = [1]; nums', 'slice'],
  ['py', 'Pyright', 'def f(nums: list[int]):\n    nums', 'append'],
]) {
  test('LSP · ' + lang + ' · ' + server + ' gợi ý thành viên và chèn vào mã', async ({ page }) => {
    await openProblem(page)
    await page.getByLabel('Ngôn ngữ').selectOption(lang)
    await write(page, source)
    const result = page.waitForResponse((r) => r.url().endsWith('/api/completions'), { timeout: 35000 })
    await page.keyboard.press('.')
    const res = await result
    expect(res.status()).toBe(200)
    expect((await res.json()).some((x: { label: string }) => x.label.includes(member))).toBe(true)
    if (lang === 'js' || lang === 'ts')
      await expect(page.locator('.suggest-widget .monaco-list-row').first()).toBeVisible()
    await page.keyboard.type(member.slice(0, 3))
    const item = page.locator('.suggest-widget .monaco-list-row').filter({ hasText: member }).first()
    await expect(item).toBeVisible({ timeout: 12000 })
    await item.dblclick()
    await expect(page.locator('.view-lines').first()).toContainText('nums.' + member)
  })
}
test('CJ01 · 384px keeps language visible across timeout and recovery', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 900 })
  await page.route('**/api/completions/prepare', route => {
    const language = route.request().postDataJSON().language
    if (language === 'cpp') return route.fulfill({ status: 503, json: {} })
    return route.fulfill({ json: language === 'rs' ? { ready: false, readyBy: 'timeout' } : { ready: true, readyBy: 'initialize' } })
  })
  const { problems } = await (await page.request.get('/api/data')).json()
  const problem = problems.find((p: { slug: string }) => p.slug === 'two-sum')
  await page.goto('/problems/' + problem.id)
  await page.getByRole('button', { name: 'Mã nguồn', exact: true }).click()
  const language = page.getByLabel('Ngôn ngữ', { exact: true })
  const hint = page.getByLabel('Trạng thái gợi ý mã')
  await language.selectOption('cpp')
  await expect(hint).toContainText('tạm ngưng')
  await expect(language).toBeInViewport({ ratio: 1 })
  await expect(hint).toBeInViewport({ ratio: 1 })
  expect(await hint.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  expect(await language.evaluate(el => el.clientWidth)).toBeGreaterThan(53)
  await language.selectOption('rs')
  await expect(hint).toContainText('chưa sẵn sàng')
  await language.selectOption('py')
  await expect(hint).toHaveText('Gợi ý sẵn sàng')
})
test('CJ01 · Ctrl+Space hiển thị và chèn std::cout', async ({ page }) => {
  await openProblem(page)
  await page.getByLabel('Ngôn ngữ').selectOption('cpp')
  await expect(page.getByLabel('Trạng thái gợi ý mã')).toHaveText('Gợi ý sẵn sàng', { timeout: 35000 })
  await write(page, '#include <iostream>\nint main(){ std::co')
  await page.keyboard.press('Control+Space')
  const suggestions = page.getByRole('listbox', { name: 'Suggest' })
  await expect(suggestions).toBeVisible({ timeout: 12000 })
  const cout = suggestions.getByRole('option', { name: /^cout\b/ }).first()
  for (let step = 0; step < 40 && !(await cout.isVisible()); step++) await page.keyboard.press('ArrowDown')
  await expect(cout).toBeVisible({ timeout: 12000 })
  await cout.dblclick()
  await expect(page.locator('.view-lines').first()).toContainText('std::cout')
})
test('LSP · Ctrl+Space trong Vim Insert và tắt gợi ý', async ({ page }) => {
  await openProblem(page)
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await write(page, 'names = ["abc"]\nnames.ap')
  await toggle(page, 'Chế độ Vim')
  await page.locator('.view-lines').first().click()
  await page.keyboard.press('Shift+KeyA')
  await page.keyboard.press('Control+Space')
  await expect(
    page.locator('.suggest-widget .monaco-list-row').filter({ hasText: 'append' }).first(),
  ).toBeVisible({ timeout: 12000 })
  await page.keyboard.press('Escape')
  await toggle(page, 'Gợi ý mã từ LSP')
  await page.reload()
  await page.getByTitle('Cài đặt').click()
  await expect(page.getByLabel('Gợi ý mã từ LSP')).not.toBeChecked()
})

test('LSP · chuẩn bị khi mở bài và đổi ngôn ngữ mà không gửi bản nháp', async ({ page }) => {
  for (const language of ['cpp', 'go']) {
    const event = page.waitForResponse(
      (r) => r.url().endsWith('/api/completions/prepare') && r.request().postDataJSON().language === language,
    )
    if (language === 'cpp') await openProblem(page)
    else await page.getByLabel('Ngôn ngữ').selectOption(language)
    const response = await event
    expect(response.request().postDataJSON()).toEqual({ language })
    expect(response.ok()).toBe(true)
    expect(await response.json()).toMatchObject({ ready: true })
  }
})
test('LSP · clangd vẫn gợi ý thành viên vector và struct khi tắt chỉ mục nền', async ({ page }) => {
  for (const [source, expected] of [
    ['#include <vector>\nvoid f(std::vector<int> v){v.pus', 'push_back'],
    ['struct Point{int coordinate;}; void f(Point v){v.coo', 'coordinate'],
  ]) {
    const lines = source.split('\n')
    const response = await page.request.post('/api/completions', {
      headers: { origin },
      data: { language: 'cpp', source, line: lines.length - 1, character: lines.at(-1)!.length },
    })
    await expect(response).toBeOK()
    expect((await response.json()).some((item: { label: string }) => item.label.includes(expected))).toBe(
      true,
    )
  }
})

async function prepare(page: Page, language: string) {
  const response = await page.request.post('/api/completions/prepare', {
    headers: { origin },
    data: { language },
  })
  await expect(response).toBeOK()
  return response.json()
}
test('LSP · đợi tín hiệu sẵn sàng của Rust, Java và C#', async ({ page }) => {
  for (const [language, readyBy] of [
    ['rs', 'serverStatus'],
    ['java', 'ServiceReady'],
    ['cs', 'diagnostics'],
  ]) {
    expect(await prepare(page, language)).toMatchObject({ ready: true, readyBy })
  }
})
test('LSP · giữ phiên được sử dụng gần đây qua năm ngôn ngữ', async ({ page }) => {
  for (const lang of ['c', 'cpp', 'go', 'py', 'js']) await prepare(page, lang)
  expect(await prepare(page, 'c')).toMatchObject({ reused: true, reopened: false })
})
test('LSP · dùng lại thư viện sau khi đóng tài liệu không hoạt động', async ({ page }) => {
  test.setTimeout(185000)
  const cases = [
    ['rs', 'fn main(){let v = String::new();v.pus', 'push_str'],
    ['java', 'class Main{void f(String s){s.sub', 'substring'],
    ['cs', 'class Program{void F(string s){s.Sub', 'Substring'],
  ]
  for (const [language] of cases) await prepare(page, language)
  await new Promise((resolve) => setTimeout(resolve, 92000))
  for (const [language, source, member] of cases) {
    expect(await prepare(page, language)).toMatchObject({ reused: true, reopened: true })
    const response = await page.request.post('/api/completions', {
      headers: { origin },
      data: { language, source, line: 0, character: source.length },
    })
    await expect(response).toBeOK()
    expect((await response.json()).some((item: { label: string }) => item.label.includes(member))).toBe(true)
  }
})
