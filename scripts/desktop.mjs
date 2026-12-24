import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const runtime = fileURLToPath(new URL('../src-tauri/runtime/', import.meta.url))
rmSync(runtime, { recursive: true, force: true })
mkdirSync(runtime)
for (const name of [
  'src',
  'public',
  'drizzle',
  'index.html',
  'vite.config.ts',
  'tsconfig.json',
  'package.json',
  'package-lock.json',
  'Dockerfile',
  'compose.yaml',
]) {
  cpSync(name, runtime + name, { recursive: true })
}
const hash = createHash('sha256')
for (const entry of readdirSync(runtime, { recursive: true, withFileTypes: true })) {
  if (entry.isFile()) hash.update(entry.name).update(readFileSync(entry.parentPath + '/' + entry.name))
}
const image = 'mjfilmwin-runtime:' + hash.digest('hex').slice(0, 16)
writeFileSync(
  runtime + 'compose.override.yaml',
  `services:
  app:
    image: ${image}
  lsp:
    image: ${image}-lsp
  worker:
    restart: on-failure
    image: ${image}
    environment:
      JUDGE_NAMESPACE: "mjfilmwin-"
networks:
  default:
    ipam:
      config: [{subnet: 10.247.74.64/28}]
  suggestions:
    ipam:
      config: [{subnet: 10.247.74.80/28}]
`,
)
writeFileSync(runtime + 'image.txt', image)
