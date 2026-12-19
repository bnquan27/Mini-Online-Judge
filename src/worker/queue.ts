import { sql } from 'drizzle-orm'
import type { Query } from '../server/db'
import type { Job, Result } from '../shared/model'
export async function claim(q: Query) {
  return (
    await q<Job>(
      sql`update submissions set status='RUNNING',attempts=attempts+1,lease=now()+interval '60 seconds' where id=(select id from submissions where status='PENDING' order by (kind='RUN') desc,created,id for update skip locked limit 1) returning *`,
    )
  )[0]
}
export async function reap(q: Query) {
  return q<{ id: number }>(
    sql`update submissions set status='DONE',verdict='SYSTEM_ERROR',finished=now(),progress=null where status='RUNNING' and lease<now() returning id`,
  )
}
export function evaluate(j: Job, results: Result[]) {
  const tests = j.snapshot.tests
  if (results.length !== tests.length || results.some((r) => r.verdict === 'SYSTEM_ERROR'))
    throw Error('Incomplete results')
  let total = 0,
    passed = 0,
    verdict = 'AC'
  tests.forEach(({ weight }, i) => {
    const w = j.kind === 'RUN' ? 1 : weight
    total += w
    if (results[i].verdict === 'AC') passed += w
    else if (w && verdict === 'AC') verdict = results[i].verdict
  })
  if (!total) throw Error('No weighted tests')
  return { verdict, score: ((passed / total) * j.maximum * (100 - j.penalty)) / 100 }
}
export async function finish(
  q: Query,
  j: Job,
  results: Result[],
  failure?: 'SYSTEM_ERROR' | 'CE',
  output = '',
) {
  const { verdict, score } = failure
    ? { verdict: failure, score: failure === 'CE' ? 0 : null }
    : evaluate(j, results)
  await q(
    sql`update submissions set status='DONE',finished=now(),verdict=${verdict},progress=null,score=${j.kind === 'RUN' ? null : score},results=${JSON.stringify(results)},output=${output} where id=${j.id} and status='RUNNING'`,
  )
}
export async function progress(q: Query, j: Job, message: string, results: Result[]) {
  if (
    !(
      await q(
        sql`update submissions set lease=now()+interval '60 seconds',progress=${message},results=${JSON.stringify(results)} where id=${j.id} and status='RUNNING' returning id`,
      )
    ).length
  )
    throw Error('Lease expired')
}
export const matches = (actual: string, expected: string, exact: boolean) =>
  exact
    ? actual === expected
    : actual.trim().split(/\s+/).join(' ') === expected.trim().split(/\s+/).join(' ')
