import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
await import('/app/lsp.mjs')
const limit = Number(readFileSync('/sys/fs/cgroup/memory.max', 'utf8'))
const pressure = () =>
  Number(readFileSync('/sys/fs/cgroup/memory.current', 'utf8')) -
  Number(readFileSync('/sys/fs/cgroup/memory.stat', 'utf8').match(/^inactive_file (\d+)/m)[1])
async function prepare(uid) {
  const r = await fetch('http://127.0.0.1:3100/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'c', uid, prepare: true }),
  })
  if (!r.ok) throw Error(await r.text())
  const { ready, reused } = await r.json()
  assert(ready)
  console.log(uid, reused, Math.round((100 * pressure()) / limit))
  return reused
}
let loaded = 0
while (loaded < 10 && pressure() < limit * 0.78) assert.equal(await prepare(++loaded), false)
assert(loaded >= 3)
if (limit <= 256 * 1024 ** 2) assert(loaded < 10)
else assert.equal(loaded, 10)
assert.equal(await prepare(1), true)
assert.equal(await prepare(loaded + 1), false)
assert.equal(await prepare(1), true)
assert.equal(await prepare(2), false)
console.log('ok', loaded, limit)
process.exit(0)
