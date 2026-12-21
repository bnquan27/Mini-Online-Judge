import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import Docker from 'dockerode'
import { sql } from 'drizzle-orm'
import { connect } from '../src/server/db'
import { initialProblem, type Job } from '../src/shared/model'
import { claim, reap } from '../src/worker/queue'
import { cleanup, grade } from '../src/worker/runner'

test('worker isolates equal submission IDs during grading and lease expiry', async () => {
  test.skip(!process.env.GITHUB_ACTIONS && process.env.JUDGE_DOCKER_TEST !== '1', 'Requires isolated Docker')
  const docker = new Docker()
  const project = 'qa-' + randomUUID()
  const namespace = 'worker-' + randomUUID()
  const image = parseEnv(readFileSync('.env', 'utf8')).PY_IMAGE
  expect(image).toMatch(/@sha256:[a-f0-9]{64}$/)
  const previous = {
    JUDGE_PROJECT: process.env.JUDGE_PROJECT,
    JUDGE_NAMESPACE: process.env.JUDGE_NAMESPACE,
    PY_IMAGE: process.env.PY_IMAGE,
  }
  const db = await connect(':memory:')
  const fixtures: Docker.Container[] = []
  async function fixture(owner: string, id: number) {
    const container = await docker.createContainer({
      Image: image,
      Cmd: ['true'],
      Labels: { 'oj.project': owner, 'oj.namespace': namespace, 'oj.submission': String(id) },
      HostConfig: { NetworkMode: 'none' },
    })
    fixtures.push(container)
    return container
  }
  try {
    Object.assign(process.env, { JUDGE_PROJECT: project, JUDGE_NAMESPACE: namespace, PY_IMAGE: image })
    await db.init()
    for (const mode of ['grade', 'expire']) {
      const tests = [{ sample: true, input: '5', expected: '5', weight: 1 }]
      const snapshot = JSON.stringify({ ...initialProblem, tests })
      await db.q(sql`insert into submissions(uid,pid,request,kind,language,source,created,late,penalty,maximum,snapshot)
        values(2,1,${randomUUID()},'SUBMIT','py','print(input())',1,false,0,10,${snapshot})`)
      const job = await claim(db.q)
      const other = await fixture(project + '-other', job.id)
      if (mode === 'grade') {
        await grade(db.q, job)
      } else {
        await fixture(project, job.id)
        await db.q(sql`update submissions set lease=now()-interval '1 minute' where id=${job.id}`)
        for (const row of await reap(db.q)) await cleanup(row.id)
      }
      const [result] = await db.q<Job>(sql`select * from submissions where id=${job.id}`)
      expect(result.verdict).toBe(mode === 'grade' ? 'AC' : 'SYSTEM_ERROR')
      const remaining = await docker.listContainers({
        all: true,
        filters: JSON.stringify({ label: ['oj.namespace=' + namespace, 'oj.submission=' + job.id] }),
      })
      expect(remaining.map((c) => c.Id)).toEqual([other.id])
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key]
      else process.env[key] = value
    }
    await Promise.all([
      db.close(),
      ...fixtures.map((c) =>
        c.remove({ force: true }).catch((err) => {
          if (err.statusCode !== 404) throw err
        }),
      ),
    ])
  }
})
