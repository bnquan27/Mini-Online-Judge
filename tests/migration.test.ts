import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { sql } from 'drizzle-orm'
import { connect } from '../src/server/db'

test('legacy migration is atomic, preserves membership history and runs once', async () => {
  const db = await connect(':memory:')
  const { q } = db
  try {
    for (const statement of readFileSync('drizzle/0001.sql', 'utf8').split(';'))
      if (statement.trim()) await q(sql.raw(statement))
    await q(sql`insert into users(code,name,email,hash,role,status,reason) values
      ('GV','Teacher','teacher@demo.vn','hash','instructor','ACTIVE',null),
      ('GV2','Other','other@test.vn','hash','instructor','ACTIVE',null),
      ('01','One','one@test.vn','hash1','student','PENDING',null),
      ('02','Two','two@test.vn','hash2','student','REJECTED','Sai lớp'),
      ('03','Three','three@test.vn','hash3','student','LOCKED',null)`)
    await q(sql`insert into problems(slug,data) values('old','{}')`)
    await q(sql`insert into assignments(data) values('{}')`)
    await q(
      sql`insert into submissions(uid,pid,aid,request,kind,language,source,created,late,penalty,maximum,snapshot,score,attempts) values(3,1,1,'legacy','SUBMIT','py','code',123,false,0,10,'{"a":7}',8,2)`,
    )
    await expect(db.init()).rejects.toThrow('chủ lớp')
    await q(sql`delete from users where id=2`)
    await q(sql`update users set code='gv' where id=5`)
    await expect(db.init()).rejects.toThrow()
    expect(await q(sql`select status from users where id=3`)).toEqual([{ status: 'PENDING' }])
    expect(await q(sql`select to_regclass('classes') as id`)).toEqual([{ id: null }])
    await q(sql`update users set code='03' where id=5`)
    await db.init()
    await q(sql`insert into users(code,name,email,hash) values('04','Four','four@test.vn','hash4')`)
    await db.init()
    expect(
      await q(
        sql`select u.status,m.status as membership,m.reason,u.hash from users u join class_members m on u.id=m.student_id order by u.id`,
      ),
    ).toEqual([
      { status: 'ACTIVE', membership: 'REQUESTED', reason: null, hash: 'hash1' },
      { status: 'ACTIVE', membership: 'REJECTED', reason: 'Sai lớp', hash: 'hash2' },
      { status: 'LOCKED', membership: 'REMOVED', reason: null, hash: 'hash3' },
    ])
    expect(
      await q(
        sql`select s.id,s.score,s.snapshot,s.attempts,c.owner_id,p.owner_id as author from submissions s join assignments a on s.aid=a.id join classes c on c.id=a.class_id join problems p on p.id=s.pid`,
      ),
    ).toEqual([{ id: 1, score: 8, snapshot: { a: 7 }, attempts: 2, owner_id: 1, author: 1 }])
    await expect(q(sql`update classes set owner_id=3`)).rejects.toThrow()
    await expect(
      q(sql`insert into class_members(class_id,student_id,status) values(1,1,'ACTIVE')`),
    ).rejects.toThrow()
  } finally {
    await db.close()
  }
}, 30000)
