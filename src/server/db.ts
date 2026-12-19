import { templates, twoSum } from '../shared/solution'
import { drizzle } from 'drizzle-orm/node-postgres'
import { drizzle as embedded } from 'drizzle-orm/pglite'
import { PGlite } from '@electric-sql/pglite'
import { sql, type SQL } from 'drizzle-orm'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { hash } from 'argon2'
import { initialProblem } from '../shared/model'

type Executor = { execute: (statement: SQL) => PromiseLike<{ rows: unknown[] }> }
function queries(db: Executor) {
  return async function query<T = Record<string, unknown>>(statement: SQL) {
    return (await db.execute(statement)).rows as T[]
  }
}
export type Query = ReturnType<typeof queries>
export type DB = Awaited<ReturnType<typeof connect>>
export async function connect(path = process.env.DATA_DIR || '.data') {
  const pool =
    process.env.DATABASE_URL && path !== ':memory:'
      ? new pg.Pool({ connectionString: process.env.DATABASE_URL })
      : null
  const lite = pool ? null : new PGlite(path === ':memory:' ? undefined : path)
  const db = pool ? drizzle(pool) : embedded(lite!)
  const q = queries(db)
  async function transaction<T>(work: (q: Query) => Promise<T>) {
    return db.transaction(async (tx) => {
      const run = queries(tx)
      await run(sql`LOCK TABLE assignments IN SHARE ROW EXCLUSIVE MODE`)
      return work(run)
    })
  }
  async function init() {
    for (const stmt of readFileSync('drizzle/0001.sql', 'utf8').split(';'))
      if (stmt.trim()) await q(sql.raw(stmt))
    await transaction(async (run) => {
      if (!(await run(sql`select id from users limit 1`)).length) {
        for (const [code, name, email, role] of [
          ['GV01', 'Nguyễn Minh Anh', 'teacher@demo.vn', 'instructor'],
          ['00123', 'Trần Gia Huy', 'student@demo.vn', 'student'],
        ]) {
          await run(
            sql`insert into users(code,name,email,role,status,hash) values(${code},${name},${email},${role},'ACTIVE',${await hash(process.env.DEMO_PASSWORD || 'MiniJudge@123')})`,
          )
        }
        for (const [i, title, slug, statement, tags, examples] of [
          [
            0,
            'Tổng hai số',
            'tong-hai-so',
            'Cho hai số nguyên $a$ và $b$. Hãy tính tổng của chúng.\n\n### Input\nMột dòng chứa hai số nguyên cách nhau bởi dấu cách.\n\n### Output\nIn ra một số nguyên duy nhất là $a+b$.\n\n### Ràng buộc\n$-10^9 ≤ a,b ≤ 10^9$.',
            'Toán học, Cơ bản',
            [
              ['2 3', '5'],
              ['-8 3', '-5'],
              ['0 0', '0'],
              ['100 12', '112'],
              ['4 -9', '-5'],
            ],
          ],
          [
            1,
            'Dãy con có tổng lớn nhất',
            'day-con',
            'Tìm tổng lớn nhất của một đoạn liên tiếp không rỗng.\n\n### Input\nDòng đầu chứa $1 ≤ n ≤ 10^5$. Dòng sau chứa $n$ số nguyên trong đoạn $[-1000,1000]$.\n\n### Output\nIn tổng lớn nhất.',
            'Mảng, Quy hoạch động',
            [
              ['5\n-2 3 -1 4 -5', '6'],
              ['2\n-2 -3', '-2'],
              ['1\n0', '0'],
            ],
          ],
        ] as const) {
          const p = {
            ...initialProblem,
            slug,
            title,
            statement,
            tags,
            difficulty: i ? 'Trung bình' : 'Dễ',
            status: 'PUBLIC',
            tests: examples.map(([input, expected], j) => ({
              input,
              expected,
              sample: j < 2,
              weight: j + 1,
            })),
          }
          await run(sql`insert into problems(slug,data) values(${slug},${JSON.stringify(p)})`)
        }
      }
      const problem = {
        ...initialProblem,
        ...templates(twoSum),
        solution: twoSum,
        title: 'Two Sum',
        slug: 'two-sum',
        tags: 'Mảng, Bảng băm',
        status: 'PUBLIC',
        statement:
          'Cho mảng số nguyên `nums` và số nguyên `target`. Trả về hai chỉ số khác nhau có tổng giá trị tương ứng bằng `target`. Chỉ số bắt đầu từ 0. Mỗi test có đúng một cặp đáp án. Bạn có thể trả về hai chỉ số theo bất kỳ thứ tự nào.\n\nVí dụ, với `[2,7,11,15]` và `9`, ta có `nums[0] + nums[1] = 9`.',
        tests: [
          ['[2,7,11,15]\n9', '[0,1]'],
          ['[3,2,4]\n6', '[1,2]'],
          ['[3,3]\n6', '[0,1]'],
          ['[-4,2,7,1]\n-3', '[0,3]'],
          ['[8,0,4,0]\n0', '[1,3]'],
        ].map(([input, expected], i) => ({ input, expected, sample: i < 2, weight: 1 })),
      }
      await run(
        sql`insert into problems(slug,data) select ${problem.slug},${JSON.stringify(problem)} where not exists(select 1 from problems where slug=${problem.slug})`,
      )
    })
  }
  return {
    q,
    transaction,
    init,
    close: async () => {
      await (pool ? pool.end() : lite!.close())
    },
  }
}
