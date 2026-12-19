import { expect, test, vi, beforeAll, afterAll } from 'vitest'
import { PassThrough, type Writable } from 'node:stream'
import { sql } from 'drizzle-orm'
import { connect } from '../src/server/db'
import { claim } from '../src/worker/queue'
import { grade } from '../src/worker/runner'
import { initialProblem, type Job } from '../src/shared/model'
const mock = vi.hoisted(() => ({
  create: vi.fn(),
  remove: vi.fn(),
  steps: [] as { code: number; out?: string; err?: string; oom?: boolean }[],
}))
vi.mock('dockerode', () => ({
  default: class {
    createContainer = mock.create
    listContainers = async () => [{ Id: 'test' }]
    getContainer = () => ({ remove: mock.remove })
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
  vi.stubEnv('CPP_IMAGE', 'gcc@sha256:' + 'a'.repeat(64))
  vi.stubEnv('PY_IMAGE', 'python@sha256:' + 'b'.repeat(64))
  mock.remove.mockResolvedValue(undefined)
  mock.create.mockImplementation(() => {
    let oom = false
    return {
      start: async () => {},
      kill: async () => {},
      remove: mock.remove,
      inspect: async () => ({ State: { OOMKilled: oom } }),
      exec: async ({ Cmd }: { Cmd: string[] }) => {
        const step = Cmd[0] === 'cat' ? { out: '65536', code: 0 } : mock.steps.shift()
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
async function run(steps: typeof mock.steps, language = 'cpp') {
  mock.steps =
    language === 'compile-error' ? [{ code: 1, err: 'invalid source' }] : [{ code: 0 }, ...steps]
  if (language === 'compile-error') language = 'cpp'
  const tests = steps.map((_, i) => ({ sample: i === 0, input: '2 3', expected: '5', weight: i + 1 }))
  await db.q(
    sql`insert into submissions(uid,pid,request,kind,language,source,created,late,penalty,maximum,snapshot) values(2,1,${crypto.randomUUID()},'SUBMIT',${language},'fixture',1,false,0,10,${JSON.stringify({ ...initialProblem, tests })})`,
  )
  const j = await claim(db.q)
  await grade(db.q, j)
  return (await db.q<Job>(sql`select * from submissions where id=${j.id}`))[0]
}
test('restricted runner, partial credit and no hidden output stored', async () => {
  const j = await run([
    { code: 0, out: '4' },
    { code: 0, out: '5', err: 'SECRET' },
  ])
  expect(j.verdict).toBe('WA')
  expect(j.score).toBeCloseTo(20 / 3)
  expect(j.results[1]).toEqual({ index: 2, hidden: true, verdict: 'AC' })
  expect(mock.create).toHaveBeenCalledWith(
    expect.objectContaining({
      User: '65534:65534',
      HostConfig: expect.objectContaining({
        NetworkMode: 'none',
        ReadonlyRootfs: true,
        CapDrop: ['ALL'],
        SecurityOpt: ['no-new-privileges'],
      }),
    }),
  )
  expect(mock.remove).toHaveBeenCalled()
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
