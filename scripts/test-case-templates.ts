import { writeFile } from 'node:fs/promises'
import { encode } from '../src/client/test-cases/codec'

const folder = new URL('../public/templates/', import.meta.url)
const tests = [
  [2, 3],
  [-8, 3],
  [0, 0],
  [100, 200],
  [-100, -200],
].map(([a, b], i) => ({
  input: `${a} ${b}`,
  expected: String(a + b),
  sample: i < 2,
  weight: 1,
}))
await writeFile(new URL('01.in', folder), tests[0].input)
await writeFile(new URL('01.out', folder), tests[0].expected)
for (const format of ['zip', 'xlsx'] as const) {
  const blob = await encode(tests, format)
  await writeFile(new URL(`mau-test-case.${format}`, folder), new Uint8Array(await blob.arrayBuffer()))
}
