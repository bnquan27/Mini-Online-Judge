import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const [command, ...prefix] = process.argv.includes('--wsl')
  ? ['wsl.exe', '-d', 'Ubuntu-24.04', '-u', 'root', '--', 'docker']
  : ['docker']
let env = existsSync('.env') ? readFileSync('.env', 'utf8') : ''
for (const [key, tag] of [
  ['CPP_IMAGE', 'gcc:14-bookworm'],
  ['PY_IMAGE', 'python:3.13-slim-bookworm'],
]) {
  const value = env.match(new RegExp('^' + key + '=(.*)$', 'm'))?.[1]
  execFileSync(command, [...prefix, 'pull', value || tag], { stdio: 'inherit' })
  if (!value) {
    const digest = execFileSync(
      command,
      [...prefix, 'image', 'inspect', '--format', '{{index .RepoDigests 0}}', tag],
      { encoding: 'utf8' },
    ).trim()
    if (!digest.includes('@sha256:')) throw Error('Missing image digest')
    const pin = key + '=' + digest
    env = value === undefined ? env.trimEnd() + '\n' + pin + '\n' : env.replace(key + '=', pin)
  }
}
writeFileSync('.env', env)
