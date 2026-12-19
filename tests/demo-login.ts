import { chromium, expect } from '@playwright/test'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
try {
  for (const [role, email, path] of [
    ['Sinh viên', 'student@demo.vn', '/dashboard'],
    ['Giảng viên', 'teacher@demo.vn', '/teacher/dashboard'],
  ]) {
    const page = await browser.newPage({ baseURL: process.env.ORIGIN || 'http://localhost:3000' })
    await page.goto('/login')
    const login = page.getByRole('button', { name: 'Đăng nhập', exact: true })
    await page.getByLabel('Email').fill(email)
    await page.locator('[name=password]').fill('MiniJudge@123 ')
    await login.click()
    await expect(page.getByRole('alert')).toContainText('khoảng trắng')
    await page.getByRole('button', { name: role, exact: true }).click()
    await expect(page.getByLabel('Email')).toHaveValue(email)
    await expect(page.getByRole('alert')).toHaveCount(0)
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
