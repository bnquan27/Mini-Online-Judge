import { toolchains } from './toolchains'
import { multiplier } from '../shared/languages'
import { normalized } from '../shared/solution'
import { program, testInput } from './solution'
import Docker from 'dockerode'
import { Writable } from 'node:stream'
import { finished } from 'node:stream/promises'
import type { Job, Result } from '../shared/model'
import type { Query } from '../server/db'
import { progress, finish, matches } from './queue'
const docker = new Docker()
export function workerScope() {
  const { JUDGE_PROJECT: project, JUDGE_NAMESPACE: namespace } = process.env
  const valid = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/
  if (!project || !valid.test(project)) throw Error('Invalid JUDGE_PROJECT')
  if (!namespace || !valid.test(namespace)) throw Error('Invalid JUDGE_NAMESPACE')
  return { 'oj.project': project, 'oj.namespace': namespace }
}
const submissionLabels = (id: number) => ({ ...workerScope(), 'oj.submission-id': String(id) })
export async function cleanup(id: number) {
  const labels = Object.entries(submissionLabels(id))
  for (const c of await docker.listContainers({
    all: true,
    filters: JSON.stringify({
      label: labels.map(([key, value]) => key + '=' + value),
    }),
  })) {
    if (!labels.every(([key, value]) => c.Labels?.[key] === value)) continue
    await docker
      .getContainer(c.Id)
      .remove({ force: true })
      .catch(() => {})
  }
}
async function create(j: Job) {
  const Image =
    j.language === 'cpp' || j.language === 'c'
      ? process.env.CPP_IMAGE
      : j.language === 'py'
        ? process.env.PY_IMAGE
        : process.env.TOOLS_IMAGE
  if (!Image || !/^(?:[^@]+@)?sha256:[a-f0-9]{64}$/.test(Image)) throw Error('Pin runner image')
  const files = j.language === 'cs' || j.language === 'go' ? 256 : 64
  const Memory = j.snapshot.memory * 1048576
  const c = await docker.createContainer({
    Image,
    User: '65534:65534',
    Env: j.language === 'cs' ? ['DOTNET_EnableWriteXorExecute=0'] : [],
    WorkingDir: '/tmp',
    Cmd: ['sleep', '600'],
    Labels: submissionLabels(j.id),
    HostConfig: {
      NetworkMode: 'none',
      ReadonlyRootfs: true,
      CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges'],
      PidsLimit: 48,
      NanoCpus: 1e9,
      Memory,
      MemorySwap: Memory,
      Tmpfs: { '/tmp': 'rw,exec,nosuid,nodev,size=64m,mode=1777' },
      Ulimits: [
        { Name: 'nofile', Soft: files, Hard: files },
        { Name: 'fsize', Soft: 16777216, Hard: 16777216 },
      ],
    },
  })
  await c.start()
  return c
}
async function execute(c: Docker.Container, cmd: string[], limit: number) {
  const e = await c.exec({
    Cmd: cmd,
    AttachStdout: true,
    AttachStderr: true,
    Tty: false,
  })
  const stream = await e.start({ hijack: true, stdin: false })
  let size = 0,
    overflow = false,
    timeout = false
  const out: Buffer[] = [],
    err: Buffer[] = []
  const stop = () => {
    void c.kill().catch(() => {})
  }
  const collector = (target: Buffer[]) =>
    new Writable({
      write(chunk, _, done) {
        size += chunk.length
        if (size <= 1048576) target.push(chunk)
        else if (!overflow) {
          overflow = true
          stop()
        }
        done()
      },
    })
  docker.modem.demuxStream(stream, collector(out), collector(err))
  const timer = setTimeout(() => {
    timeout = true
    stop()
  }, limit + 2000)
  try {
    await finished(stream, { writable: false }).catch((e) => {
      if (!timeout && !overflow) throw e
    })
  } finally {
    clearTimeout(timer)
  }
  const inspection = await e.inspect()
  if (inspection.ExitCode == null && !timeout && !overflow) throw Error('No exit code')
  const clean = (b: Buffer[]) => Buffer.concat(b).toString().replaceAll('\0', '�')
  return {
    stdout: clean(out),
    stderr: clean(err),
    code: inspection.ExitCode,
    overflow,
    timeout,
    oom: (await c.inspect()).State.OOMKilled,
  }
}
async function containerPeakKiB(c: Docker.Container) {
  const peak = await execute(c, ['cat', '/sys/fs/cgroup/memory.peak'], 500)
  const bytes = Number(peak.stdout)
  if (peak.code !== 0 || peak.timeout || peak.overflow || peak.oom) return
  if (Number.isSafeInteger(bytes) && bytes > 0) return Math.ceil(bytes / 1024)
}
const encode = (s: string) => Buffer.from(s).toString('base64')
export async function grade(q: Query, j: Job) {
  const p = j.snapshot,
    cpp = j.language === 'cpp',
    tool = toolchains[j.language],
    results: Result[] = []
  const start = Date.now()
  let c: Docker.Container | undefined
  try {
    const order = [...p.tests.entries()].sort(([, a], [, b]) => Number(b.sample) - Number(a.sample))
    for (const [i, t] of order) {
      if (Date.now() - start > 300000) throw Error('Job budget exceeded')
      if (!c) {
        await progress(q, j, tool.build ? 'Đang biên dịch' : 'Đang chuẩn bị', results)
        c = await create(j)
        const build = await execute(
          c,
          [
            'sh',
            '-c',
            'echo ' +
              encode(p.solution ? program(p.solution, j.source, cpp) : j.source) +
              ' | base64 -d > ' +
              tool.file +
              ' || exit 125' +
              (tool.build ? '; timeout -k 1 15 ' + tool.build : ''),
          ],
          18000,
        )
        if (build.code || build.overflow || build.timeout || build.oom) {
          const infrastructure =
            !tool.build ||
            (build.code != null && [125, 126, 127].includes(build.code)) ||
            (j.language === 'go' && build.code === 1 && !build.overflow && !build.timeout && !build.oom &&
              /^go: error obtaining buildID for go tool \w+: (?:pipe2|fork\/exec [^\n]+): too many open files\s*$/.test(build.stderr))
          if (infrastructure) return await finish(q, j, [], 'SYSTEM_ERROR')
          return await finish(
            q,
            j,
            [],
            'CE',
            (build.stderr || build.stdout).slice(0, 4096) || 'Vượt giới hạn biên dịch',
          )
        }
      }
      await progress(q, j, 'Đang chấm test ' + (results.length + 1) + ' / ' + p.tests.length, results)
      const limit = p.time * multiplier(j.language)
      const before = performance.now()
      const run = await execute(
        c,
        [
          'sh',
          '-c',
          'echo ' +
            encode(p.solution ? testInput(p.solution, t.input, cpp) : t.input) +
            ' | base64 -d | timeout -k 0.2 ' +
            limit / 1000 +
            ' ' +
            tool.run,
        ],
        limit,
      )
      const ms = Math.round(performance.now() - before)
      const verdict = run.oom
        ? 'MLE'
        : run.overflow
          ? 'RE'
          : run.timeout || run.code === 124 || run.code === 137
            ? 'TLE'
            : run.code
              ? 'RE'
              : 'custom' in t ||
                  (p.solution
                    ? normalized(p.solution, run.stdout) === normalized(p.solution, t.expected)
                    : matches(run.stdout, t.expected, p.exact))
                ? 'AC'
                : 'WA'
      const killed = run.timeout || run.overflow || run.oom
      const kb = t.sample && !killed ? await containerPeakKiB(c) : undefined
      results.push(
        t.sample
          ? {
              index: i + 1,
              verdict,
              hidden: false,
              input: t.input,
              expected: t.expected,
              stdout: run.stdout.slice(-8192),
              ms,
              kb,
              error: run.overflow
                ? 'Output limit exceeded'
                : run.stderr.slice(-4096) || (run.code ? 'Exit ' + run.code : ''),
            }
          : { index: i + 1, hidden: true, verdict },
      )
      if (killed) {
        await c.remove({ force: true })
        c = undefined
      }
    }
    await finish(
      q,
      j,
      results.sort((a, b) => a.index - b.index),
    )
  } finally {
    await cleanup(j.id)
  }
}
