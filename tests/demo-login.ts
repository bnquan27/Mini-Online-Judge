import { chromium, expect } from '@playwright/test'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
try {
  for (const [role, email, path] of [
    ['Sinh viên', 'huytg@email.com', '/dashboard'],
    ['Giảng viên', 'anhnm@email.com', '/teacher/dashboard'],
  ]) {
    const page = await browser.newPage({ baseURL: process.env.ORIGIN || 'http://localhost:3000' })
    await page.goto('/login')
    const login = page.getByRole('button', { name: 'Đăng nhập', exact: true })
    const password = page.locator('[name=password]')
    const secret = process.env.DEMO_PASSWORD || 'MiniJudge@123'
    await expect(page.getByLabel('Email')).toHaveValue('')
    await expect(password).toHaveValue('')
    await expect(page.getByRole('button', { name: /^(Sinh viên|Giảng viên)$/ })).toHaveCount(0)
    await page.getByLabel('Email').fill(email)
    await password.fill(secret + ' ')
    await login.click()
    await expect(page.getByRole('alert')).toContainText('khoảng trắng')
    await password.fill(secret)
    await expect(page.getByLabel('Email')).toHaveValue(email)
    await login.click()
    await expect(page).toHaveURL(path)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page).toHaveURL(path)
    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(page).toHaveURL('/login')
    await page.close()
    console.log(role, path, 'OK')
  }
} finally {
  await browser.close()
}
