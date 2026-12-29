import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { expect, chromium } from '@playwright/test'

mkdirSync('test-results', { recursive: true })
const profile = mkdtempSync(join(process.cwd(), 'test-results', 'webview-'))
const app = spawn('src-tauri/target/release/mini-judge.exe', [], {
  windowsHide: true,
  env: {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9367',
  },
})
let browser
try {
  for (let i = 0; i < 60 && !browser; i++) {
    if (app.exitCode !== null) throw Error('Close the existing Mini Online Judge window first')
    await delay(500)
    browser = await chromium.connectOverCDP('http://127.0.0.1:9367').catch(() => null)
  }
  if (!browser) throw Error('WebView2 unavailable')
  const context = browser.contexts()[0]
  const page = context.pages()[0] || (await context.waitForEvent('page'))
  let previous
  for (let i = 0; i < 600 && !page.url().startsWith('http://localhost:3049/'); i++) {
    const status = await page
      .locator('body')
      .innerText()
      .catch(() => '')
    if (status !== previous) console.log(status)
    if (status.includes('Thử lại')) throw Error('Startup failed')
    previous = status
    await delay(1000)
  }
  await page.getByLabel('Email').fill('huytg@email.com', { timeout: 20000 })
  await expect(page.getByRole('button', { name: /^(Sinh viên|Giảng viên)$/ })).toHaveCount(0)
  await page.locator('[name=password]').fill(process.env.DEMO_PASSWORD || 'MiniJudge@123')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL('http://localhost:3049/dashboard')
  await page.goto('http://localhost:3049/problems')
  await page.getByRole('searchbox').fill('LC 1480')
  await page.getByRole('link', { name: /LC 1480 · Tổng lũy kế/ }).click()
  await expect(page.getByRole('heading', { name: /^Ví dụ \d+$/ })).toHaveCount(3)
  console.log('Vietnamese LeetCode samples OK')
  await page.goto('http://localhost:3049/problems/3')
  await expect(page.locator('.view-lines').first()).toBeVisible({ timeout: 15000 })
  console.log('WebView2 login and Monaco OK')
  await page.screenshot({ path: 'test-results/desktop.png' })
  await page.getByTitle('Cài đặt').click()
  await page.getByLabel('Chế độ Vim').check()
  await page.keyboard.press('Escape')
  await expect(page.locator('.vimStatus')).toContainText(/normal/i)
  await page.locator('.view-lines').first().click()
  await page.keyboard.press('o')
  await expect(page.locator('.vimStatus')).toContainText(/insert/i)
  await page.keyboard.type('second')
  await expect(page.locator('.view-line')).toHaveText(['', 'second'])
  await page.keyboard.press('Escape')
  await page.getByTitle('Cài đặt').click()
  await page.getByLabel('Chế độ Vim').uncheck()
  await page.keyboard.press('Escape')
  console.log('Vim Normal and Insert OK')
  for (const [language, code] of [
    [
      'cpp',
      '#include <iostream>\n#include <map>\nusing namespace std;\nint main() {\n    int n, target, x;\n    cin >> n >> target;\n    map<int, int> seen;\n    for (int i = 0; i < n; i++) {\n        cin >> x;\n        if (seen.count(target - x)) {\n            cout << seen[target - x] << " " << i;\n            return 0;\n        }\n        seen[x] = i;\n    }\n}',
    ],
    [
      'py',
      'n, target = map(int, input().split())\nseen = {}\nfor i, x in enumerate(map(int, input().split())):\n    if target - x in seen:\n        print(seen[target - x], i)\n        break\n    seen[x] = i',
    ],
  ]) {
    await page.getByLabel('Ngôn ngữ').selectOption(language)
    await page.locator('.view-lines').first().click()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(
      language === 'cpp' ? '#include <vector>\nvoid f(std::vector<int> nums){ nums' : 'nums = [1]\nnums',
    )
    await page.keyboard.type(language === 'cpp' ? '.pus' : '.app')
    const method = language === 'cpp' ? 'push_back' : 'append'
    await expect(
      page.locator('.suggest-widget .monaco-list-row').filter({ hasText: method }).first(),
    ).toBeVisible({ timeout: 15000 })
    console.log(language, method, 'LSP OK')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+a')
    await page
      .locator('.monaco-editor textarea')
      .first()
      .evaluate((el, text) => {
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', text)
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
      }, code)
    const submitted = page.waitForResponse(
      (r) => r.url().endsWith('/run') && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Chạy thử' }).click()
    const response = await submitted
    expect(response.request().postDataJSON().source.replaceAll('\r', '')).toBe(code)
    const { id } = await response.json()
    await expect
      .poll(
        async () =>
          page.evaluate(
            async (id) => (await (await fetch('/api/submissions/' + id)).json()).verdict,
            id,
          ),
        { timeout: 45000 },
      )
      .toBe('AC')
    await expect(page.getByText('Accepted', { exact: true })).toBeVisible()
    console.log(language, 'sample AC')
  }
} finally {
  await browser?.close()
  app.kill()
}
