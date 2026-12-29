import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import type { Problem } from '../src/shared/model'

const origin = process.env.ORIGIN || 'http://localhost:3010'
const py = `n, target = map(int, input().split())
seen = {}
for i, x in enumerate(map(int, input().split())):
    if target - x in seen:
        print(seen[target - x], i)
        break
    seen[x] = i`
const cpp = `#include <iostream>
#include <map>
using namespace std;
int main() {
    int n, target, x;
    cin >> n >> target;
    map<int, int> seen;
    for (int i = 0; i < n; i++) {
        cin >> x;
        if (seen.count(target - x)) {
            cout << seen[target - x] << " " << i;
            return 0;
        }
        seen[x] = i;
    }
}`
let student: APIRequestContext, p: Problem
async function post(client: APIRequestContext, path: string, data: object) {
  const send = () => client.post('/api/' + path, { data, headers: { origin } })
  let res = await send()
  if (res.status() === 429 && path.endsWith('/submissions')) {
    await new Promise((resolve) => setTimeout(resolve, 61000))
    res = await send()
  }
  await expect(res).toBeOK()
  return res.json()
}
function login(client: APIRequestContext, user: string) {
  return post(client, 'auth/login', {
    email: user === 'teacher' ? 'anhnm@email.com' : 'huytg@email.com',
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
  const { id } = await post(client, 'problems/' + pid + (input === undefined ? '/submissions' : '/run'), {
    source,
    language,
    input,
    request: randomUUID(),
  })
  const get = async () => (await client.get('/api/submissions/' + id)).json()
  await expect.poll(async () => (await get()).status, { timeout: 45000 }).toBe('DONE')
  return get()
}
test('Two Sum · IDE trống cho cả hai ngôn ngữ', async ({ page }) => {
  await page.context().addCookies((await student.storageState()).cookies)
  await page.goto('/problems/' + p.id)
  await expect(page.locator('article')).toContainText('4 9')
  await expect(page.locator('article')).not.toContainText('Solution')
  expect([p.cpp, p.py]).toEqual(['', ''])
  for (const l of ['cpp', 'py']) {
    await page.getByLabel('Ngôn ngữ').selectOption(l)
    await expect(page.locator('.view-line')).toHaveText([''])
  }
})
for (const [language, source] of [
  ['cpp', cpp],
  ['py', py],
]) {
  test('Two Sum · ' + language + ' đọc stdin và ghi stdout', async () => {
    const job = await judge(source, language)
    expect(job.verdict, JSON.stringify(job.results)).toBe('AC')
    expect(job.results[0].stdout.trim()).toBe('0 1')
    expect(job.results.find((r: { hidden: boolean }) => r.hidden)).toMatchObject({
      hidden: true,
      verdict: 'AC',
    })
    expect(job.source).toBe(source)
  })
}
test('Two Sum · chạy dữ liệu tùy chỉnh', async () => {
  const job = await judge(py, 'py', '4 2\n0 -2 9 4')
  expect(job.results[0].stdout.trim()).toBe('1 3')
})
test('Two Sum · từ chối chỉ số trùng', async () => {
  expect((await judge('print(0,0)')).verdict).toBe('WA')
})

const nodeSum =
  "const [a,b] = require('node:fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number); console.log(a+b)"
for (const [language, source] of [
  ['c', '#include <stdio.h>\nint main(){int a,b; scanf("%d%d",&a,&b); printf("%d",a+b);}'],
  [
    'rs',
    'fn main(){let mut line=String::new();std::io::stdin().read_line(&mut line).unwrap();println!("{}",line.split_whitespace().map(|n| n.parse::<i32>().unwrap()).sum::<i32>());}',
  ],
  ['go', 'package main\nimport "fmt"\nfunc main(){var a,b int;fmt.Scan(&a,&b);fmt.Println(a+b)}'],
  [
    'cs',
    'using System; var s=Console.ReadLine().Split(); Console.WriteLine(int.Parse(s[0])+int.Parse(s[1]));',
  ],
  [
    'java',
    'import java.util.Scanner; public class Main { public static void main(String[] args){Scanner s=new Scanner(System.in); System.out.println(s.nextInt()+s.nextInt());}}',
  ],
  ['js', nodeSum],
  ['ts', nodeSum.replace('[a,b]', '[a,b]: number[]')],
]) {
  test('Compiler · ' + language + ' đọc stdin và vượt qua test ẩn', async () => {
    test.setTimeout(120000)
    const { problems } = await (await student.get('/api/data')).json()
    const sum = problems.find((x: Problem) => x.slug === 'tong-hai-so')
    const job = await judge(source, language, undefined, student, sum.id)
    expect(job.verdict, JSON.stringify(job)).toBe('AC')
    expect(job.results.some((r: { hidden: boolean }) => r.hidden)).toBe(true)
  })
}
