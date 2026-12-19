import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Job } from '../src/shared/model'
const origin = process.env.ORIGIN || 'http://localhost:3000'
let cookie = ''
async function call(path: string, body?: object) {
  const response = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin, cookie, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.message)
  cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie
  return result
}
await call('auth/login', {
  email: 'teacher@demo.vn',
  password: process.env.DEMO_PASSWORD || 'MiniJudge@123',
})
const cpp = '#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b;}'
const py = 'print(sum(map(int,input().split())))'
async function submit(language: string, source: string, want: string) {
  const { id } = await call('problems/1/submissions', { language, source, request: crypto.randomUUID() })
  for (let i = 0; i < 360; i++) {
    await sleep(1000)
    const j: Job = await call('submissions/' + id)
    if (j.verdict) {
      console.log(id, language, j.verdict)
      assert.equal(j.verdict, want)
      return
    }
  }
  throw Error('Worker timeout')
}
await submit('cpp', cpp, 'AC')
for (const [language, source, want] of [
  ['cpp', 'int main() {}', 'WA'],
  ['cpp', 'int main( {', 'CE'],
  ['cpp', 'int main(){for(;;){}}', 'TLE'],
  ['py', 'raise SystemExit(3)', 'RE'],
  ['py', 'print("a"*1200000)', 'RE'],
  ['py', 'input();input()', 'RE'],
]) {
  await submit(language, source, want)
  await submit('py', py, 'AC')
  await sleep(16000)
}
