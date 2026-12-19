import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Problem } from '../src/shared/model'

const origin = process.env.ORIGIN || 'http://localhost:3010'
const py = `class Solution:
    calls = 0
    def twoSum(self, nums: list[int], target: int) -> list[int]:
        self.calls += 1
        assert self.calls == 1
        print("debug")
        seen = {}
        for i, n in enumerate(nums):
            if target-n in seen:
                return [i,seen[target-n]]
            seen[n] = i`
const cpp = `class Solution {
    int calls = 0;
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        assert(++calls == 1);
        cout << "debug";
        printf("debug");
        unordered_map<int,int> seen;
        for(int i=0;i<nums.size();i++){
            if(seen.count(target-nums[i]))return {i,seen[target-nums[i]]};
            seen[nums[i]]=i;
        }
        return {};
    }
};`
let student: APIRequestContext, p: Problem
async function post(client: APIRequestContext, path: string, data: object) {
  const res = await client.post('/api/' + path, { data, headers: { origin } })
  await expect(res).toBeOK()
  return res.json()
}
function login(client: APIRequestContext, user: string) {
  return post(client, 'auth/login', {
    email: user + '@demo.vn',
    password: process.env.DEMO_PASSWORD || 'MiniJudge@123',
  })
}
test.beforeAll(async ({ playwright }) => {
  student = await playwright.request.newContext({ baseURL: origin })
  await login(student, 'student')
  p = (await (await student.get('/api/data')).json()).problems.find((x: Problem) => x.slug === 'two-sum')
  expect(p).toBeDefined()
})
test.afterAll(async () => student.dispose())
async function judge(source: string, language = 'py', input?: string, client = student, pid = p.id) {
  const { id } = await post(
    client,
    'problems/' + pid + (input === undefined ? '/submissions' : '/run'),
    { source, language, input, request: randomUUID() },
  )
  const get = async () => (await client.get('/api/submissions/' + id)).json()
  await expect.poll(async () => (await get()).status, { timeout: 45000 }).toBe('DONE')
  return get()
}
test('Solution · IDE sinh mẫu theo ngôn ngữ', async ({ page }) => {
  await login(page.request, 'student')
  await page.goto('/problems/' + p.id)
  const editor = page.locator('.monaco-editor .view-lines').first()
  await expect(editor).toContainText('vector<int> twoSum(vector<int>& nums, int target)')
  await page.getByLabel('Ngôn ngữ').selectOption('py')
  await expect(editor).toContainText('def twoSum(self, nums: list[int], target: int) -> list[int]:')
})
for (const [language, source] of [
  ['cpp', cpp],
  ['py', py],
]) {
  test('Solution · ' + language + ' tạo instance mới và nhận cặp đảo thứ tự', async () => {
    const job = await judge(source, language)
    expect(job.verdict, JSON.stringify(job.results)).toBe('AC')
    expect(job.results[0].stdout.trim()).toBe('[1,0]')
    expect(job.results.find((r: { hidden: boolean }) => r.hidden)).toMatchObject({
      hidden: true,
      verdict: 'AC',
    })
    expect(job.source).toBe(source)
  })
}
test('Solution · chạy dữ liệu tùy chỉnh', async () => {
  const job = await judge(py, 'py', '[0,-2,9,4]\n2')
  expect(job.results[0].stdout.trim()).toBe('[3,1]')
})
test('Solution · từ chối sai kiểu đầu vào', async () => {
  const res = await student.post('/api/problems/' + p.id + '/run', {
    data: { source: py, language: 'py', input: '[3,3]\n[6]', request: randomUUID() },
    headers: { origin },
  })
  expect(res.status()).toBe(400)
})
test('Solution · trả về trùng chỉ số bị chấm sai', async () => {
  expect(
    (await judge('class Solution:\n    def twoSum(self, nums, target): return [0,0]')).verdict,
  ).toBe('WA')
})
test('Solution · giảng viên cấu hình phương thức khác và chấm số nguyên', async ({ page }) => {
  await login(page.request, 'teacher')
  await page.goto('/teacher/problems/new')
  await page.getByLabel('Tên đề').fill('Test ' + randomUUID())
  await page.getByLabel('Cách chấm').selectOption('solution')
  await page.getByRole('button', { name: 'Dùng mẫu Two Sum' }).click()
  await page.getByLabel('Tên phương thức').fill('total')
  await page.getByLabel('Kiểu trả về').selectOption('int')
  await page.getByRole('button', { name: 'Xóa tham số 2' }).click()
  await page.getByRole('button', { name: 'Thêm test' }).click()
  await page.getByLabel('Input', { exact: true }).fill('[1,2,3]')
  const output = page.getByRole('textbox', { name: 'Output' })
  await output.fill('[6]')
  await page.getByText('Lưu nháp').click()
  await expect(page.getByText(/Output test 1 phải/)).toBeVisible()
  await output.fill('6')
  await page.getByText('Lưu nháp').click()
  await expect(page).toHaveURL(/problems\/\d+\/edit/)
  await page.reload()
  await expect(page.getByLabel('Mã mẫu Python')).toHaveValue(
    /def total\(self, nums: list\[int\]\) -> int:/,
  )
  const id = Number(page.url().split('/').at(-2))
  const job = await judge(
    'class Solution:\n    def total(self, nums): return sum(nums)',
    'py',
    undefined,
    page.request,
    id,
  )
  expect(job.verdict).toBe('AC')
})
