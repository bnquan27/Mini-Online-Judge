import { expect, test, vi, beforeAll, afterAll } from 'vitest'
import { PassThrough, type Writable } from 'node:stream'
import { sql } from 'drizzle-orm'
import { connect } from '../src/server/db'
import { claim, reap } from '../src/worker/queue'
import { cleanup, grade } from '../src/worker/runner'
import { initialProblem, type Job } from '../src/shared/model'
const mock = vi.hoisted(() => ({
  create: vi.fn(),
  list: vi.fn(),
  get: vi.fn(),
  peak: vi.fn(() => ({ out: '65536', code: 0 })),
  remove: vi.fn(),
  steps: [] as { code: number; out?: string; err?: string; oom?: boolean }[],
}))
vi.mock('dockerode', () => ({
  default: class {
    createContainer = mock.create
    listContainers = mock.list
    getContainer = mock.get
    modem = {
      demuxStream: (s: PassThrough, o: Writable, e: Writable) => {
        s.on('data', (buf) => {
          const { out, err } = JSON.parse(String(buf))
          if (out) o.write(Buffer.from(out))
          if (err) e.write(Buffer.from(err))
        })
      },
    }
  },
}))
const db = await connect(':memory:')
beforeAll(async () => {
  await db.init()
  vi.stubEnv('JUDGE_PROJECT', 'qa-c')
  vi.stubEnv('JUDGE_NAMESPACE', 'desktop-')
  mock.get.mockReturnValue({ remove: mock.remove })
  mock.list.mockImplementation(async () => [{ Id: 'test', Labels: mock.create.mock.lastCall?.[0].Labels }])
  vi.stubEnv('CPP_IMAGE', 'gcc@sha256:' + 'a'.repeat(64))
  vi.stubEnv('PY_IMAGE', 'python@sha256:' + 'b'.repeat(64))
  vi.stubEnv('TOOLS_IMAGE', 'tools@sha256:' + 'c'.repeat(64))
  mock.remove.mockResolvedValue(undefined)
  mock.create.mockImplementation(() => {
    let oom = false
    return {
      start: async () => {},
      kill: async () => {},
      remove: mock.remove,
      inspect: async () => ({ State: { OOMKilled: oom } }),
      exec: async ({ Cmd }: { Cmd: string[] }) => {
        const step: (typeof mock.steps)[number] | undefined =
          Cmd[0] === 'cat' ? mock.peak() : mock.steps.shift()
        if (!step) throw Error('Missing response')
        oom = !!step.oom
        return {
          start: async () => {
            const stream = new PassThrough()
            stream.end(JSON.stringify(step))
            return stream
          },
          inspect: async () => ({ ExitCode: step.code }),
        }
      },
    }
  })
}, 20000)
afterAll(async () => {
  vi.unstubAllEnvs()
  await db.close()
})
async function submit(steps: typeof mock.steps, language: string) {
  const tests = steps.map((_, i) => ({ sample: i === 0, input: '2 3', expected: '5', weight: i + 1 }))
  await db.q(
    sql`insert into submissions(uid,pid,request,kind,language,source,created,late,penalty,maximum,snapshot) values(2,1,${crypto.randomUUID()},'SUBMIT',${language},'fixture',1,false,0,10,${JSON.stringify({ ...initialProblem, tests })})`,
  )
  return claim(db.q)
}
async function run(steps: typeof mock.steps, language = 'cpp') {
  mock.steps =
    language === 'compile-error' ? [{ code: 1, err: 'invalid source' }] : [{ code: 0 }, ...steps]
  const j = await submit(steps, language === 'compile-error' ? 'cpp' : language)
  await grade(db.q, j)
  return (await db.q<Job>(sql`select * from submissions where id=${j.id}`))[0]
}
test.each(['JUDGE_PROJECT', 'JUDGE_NAMESPACE'])('cleanup refuses invalid %s before Docker', async (key) => {
  const original = process.env[key]
  mock.list.mockClear()
  try {
    for (const value of [undefined, '', ' ', 'invalid=value']) {
      vi.stubEnv(key, value)
      await expect(cleanup(42)).rejects.toThrow(key)
    }
    expect(mock.list).not.toHaveBeenCalled()
  } finally {
    vi.stubEnv(key, original)
  }
})
test('cleanup only removes its own project, namespace and submission after lease expiry', async () => {
  const job = await submit([{ code: 0 }], 'cpp')
  await db.q(sql`update submissions set lease=now()-interval '1 minute' where id=${job.id}`)
  const expired = await reap(db.q)
  expect(expired.map((row) => row.id)).toEqual([job.id])
  const labels = { 'oj.project': 'qa-c', 'oj.namespace': 'desktop-', 'oj.submission-id': String(job.id) }
  mock.get.mockClear()
  mock.list.mockResolvedValueOnce([
    { Id: 'other-stack', Labels: { ...labels, 'oj.project': 'qa-b' } },
    { Id: 'other-worker', Labels: { ...labels, 'oj.namespace': 'qa-' } },
    { Id: 'other-job', Labels: { ...labels, 'oj.submission-id': String(job.id + 1) } },
    { Id: 'unscoped', Labels: { 'oj.submission': String(job.id) } },
    { Id: 'legacy', Labels: { 'oj.submission': 'desktop-' + job.id } },
    { Id: 'ours', Labels: labels },
  ])
  await cleanup(expired[0].id)
  expect(mock.get.mock.calls).toEqual([['ours']])
  expect(JSON.parse(mock.list.mock.lastCall![0].filters).label.sort()).toEqual(
    ['oj.namespace=desktop-', 'oj.project=qa-c', 'oj.submission-id=' + job.id],
  )
})
test.each([
  ['go: error obtaining buildID for go tool compile: pipe2: too many open files', 'SYSTEM_ERROR', null],
  ['main.go:2:1: syntax error: unexpected name', 'CE', 0],
  ['main.go:3:2: cannot use "pipe2: too many open files" as int', 'CE', 0],
] as const)('Go build: %s', async (err, verdict, score) => {
  mock.steps = [{ code: 1, err }]
  const job = await submit([{ code: 0 }], 'go')
  await grade(db.q, job)
  const [row] = await db.q<Job>(sql`select * from submissions where id=${job.id}`)
  expect(row).toMatchObject({ status: 'DONE', verdict, score, output: score === null ? '' : err })
})
test('restricted runner, partial credit and no hidden output stored', async () => {
  mock.remove.mockClear()
  mock.get.mockClear()
  const j = await run([
    { code: 0, out: '4' },
    { code: 0, out: '5', err: 'SECRET' },
  ])
  expect(j.verdict).toBe('WA')
  expect(mock.create.mock.lastCall![0].Labels).not.toHaveProperty(['oj.submission'])
  expect(j.score).toBeCloseTo(20 / 3)
  expect(j.results[1]).toEqual({ index: 2, hidden: true, verdict: 'AC' })
  expect(mock.create).toHaveBeenCalledWith(
    expect.objectContaining({
      User: '65534:65534',
      Labels: { 'oj.project': 'qa-c', 'oj.namespace': 'desktop-', 'oj.submission-id': String(j.id) },
      HostConfig: expect.objectContaining({
        NetworkMode: 'none',
        ReadonlyRootfs: true,
        CapDrop: ['ALL'],
        SecurityOpt: ['no-new-privileges'],
      }),
    }),
  )
  expect(mock.get.mock.calls).toEqual([['test']])
  expect(mock.remove).toHaveBeenCalledWith({ force: true })
})
test('reports container peak only for samples and ignores failed or invalid reads', async () => {
  const pass = { code: 0, out: '5' }
  mock.peak.mockClear()
  const j = await run([pass, pass], 'py')
  expect(j.results[0].kb).toBe(64)
  expect(mock.peak).toHaveBeenCalledTimes(1)
  for (const reading of [{ code: 1, out: '8192' }, { code: 0, out: '-1024' }]) {
    mock.peak.mockReturnValueOnce(reading)
    const next = await run([pass], 'py')
    expect(next.verdict).toBe('AC')
    expect(next.results[0].kb).toBeUndefined()
  }
})
test('compilation failure returns diagnostics and releases the queue', async () => {
  const j = await run([{ code: 0 }], 'compile-error')
  expect(j.verdict).toBe('CE')
  expect(j.output).toBe('invalid source')
  expect(j.score).toBe(0)
  expect((await run([{ code: 0, out: '5' }])).verdict).toBe('AC')
})
test('timeout, non-zero exit, OOM and output limit still allow the next job', async () => {
  for (const [step, verdict] of [
    [{ code: 124 }, 'TLE'],
    [{ code: 2 }, 'RE'],
    [{ code: 137, oom: true }, 'MLE'],
    [{ code: 0, out: 'a'.repeat(1048577) }, 'RE'],
  ] as const) {
    expect((await run([step])).verdict).toBe(verdict)
    expect((await run([{ code: 0, out: '5\n' }], 'py')).verdict).toBe('AC')
  }
})
