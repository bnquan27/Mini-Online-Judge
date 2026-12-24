import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { tasks } from './film-problems.mjs'
import { initialAssignment, initialProblem } from '../src/shared/model.ts'

const port = process.argv[2]
if (!['3047', '3049'].includes(port)) throw Error('Chỉ dùng cổng demo')
const origin = `http://localhost:${port}`
const file = `.harness/film-${port}.json`
const state = existsSync(file) ? JSON.parse(readFileSync(file)) : {}
function save(key, value) {
  state[key] = value
  writeFileSync(file + '.tmp', JSON.stringify(state, null, 2))
  renameSync(file + '.tmp', file)
  console.log(key, value)
}
async function once(key, action) {
  if (!(key in state)) save(key, await action())
  return state[key]
}
async function account(email, profile) {
  let cookie = ''
  async function call(path, data) {
    const r = await fetch(origin + '/api/' + path, {
      method: data ? 'POST' : 'GET', redirect:'error',
      headers: { origin, cookie, ...(data ? {'Content-Type':'application/json'} : {}) },
      body: data ? JSON.stringify(data) : undefined,
    })
    if (r.status === 429) {
      await wait(1000 * (1 + Number(r.headers.get('retry-after') || 60)))
      return call(path, data)
    }
    if (!r.ok) throw Error(`${path} ${r.status} ${await r.text()}`)
    cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie
    const text = await r.text()
    return text ? JSON.parse(text) : null
  }
  const auth = {email, password:'MiniJudge@123'}
  if (profile && !state[email]) {
    await call('auth/register',{...profile,...auth})
    save(email,true)
  } else await call('auth/login',auth)
  return {call, id:(await call('me')).id}
}
const gv = await account('anhnm@email.com')
const sv = await account('huytg@email.com')
const data = await gv.call('data')
if (state.done) {
  if (!data.classes.some(c=>c.id===state.CSLT01 && c.code==='CSLT01')) throw Error('Sai bộ dữ liệu')
  console.log('Đã có dữ liệu demo. Không thêm bản ghi.')
  process.exit(0)
}
if (!state.CSLT01 && data.classes.some(c=>c.code==='CSLT01')) throw Error('Lớp đã tồn tại. Không ghi đè.')
const gv2 = await account('namth@email.com',{name:'Trần Hoàng Nam',role:'instructor'})
const rooms = []
for (const [owner,code,name] of [[gv,'CSLT01','Cơ sở lập trình'],[gv2,'CTDL02','Cấu trúc dữ liệu và giải thuật'],[gv,'PY03','Lập trình Python']]) {
  const id = await once(code,async()=> (await owner.call('classes',{code,name,semester:'Học kỳ 1',visibility:'DISCOVERABLE'})).id)
  rooms.push({owner,id})
}
const roster = [
  ['Lê Minh Khang','khanglm@email.com','26IT001'],
  ['Nguyễn Thu Hà','hant@email.com','26IT002'],
  ['Phan Ngọc Anh','anhpn@email.com','26IT003'],
  ['Trần Minh Đức','ductm@email.com','26IT004'],
  ['Lý Hoàng Bảo','baolh@email.com','26IT005'],
  ['Vũ Thảo Vy','vyvt@email.com','26IT006'],
  ['Hồ Hải Đăng','danghh@email.com','26IT007'],
  ['Đỗ Mỹ Linh','linhdm@email.com','26IT008'],
  ['Ngô Bảo An','annb@email.com','26IT009'],
  ['Tạ Nhật Minh','minhtn@email.com','26IT010'],
  ['Đinh Khánh Ly','lydk@email.com','26IT011'],
  ['Mai Thanh Phong','phongmt@email.com','26IT012'],
  ['Phạm Quỳnh Chi','chipq@email.com','26IT013'],
  ['Hoàng Anh Tú','tuha@email.com','26IT014'],
]
const students = [sv]
for (const [name,email,code] of roster) students.push(await account(email,{role:'student',name,code}))
for (const [k,room] of rooms.entries()) {
  const path=`classes/${room.id}`
  for(const [i,user] of students.slice(0,[15,12,6][k]).entries()) {
    const tag=`${k}-${i}`
    if (k===2 && i===0) {
      await once('invite',async()=>{await gv.call(path+'/invite',{code:'00123'});return true})
      continue
    }
    await once('join'+tag,async()=>{await user.call(path+'/join',{});return true})
    if(k===2 && i===5) continue
    await once('approve'+tag,async()=>{await room.owner.call(`${path}/members/${user.id}/approve`,{});return true})
  }
}
const day=86400000
const plans=[['01 · Phép cộng đầu tiên',0,0],['02 · Điều kiện',0,1],['03 · Số nguyên tố',0,2],['04 · Ôn tập mảng',0,3],['01 · Duyệt dãy',1,3],['02 · Sắp xếp',1,5],['03 · Tìm kiếm',1,7],['01 · Xử lý chuỗi',2,4],['02 · Tần suất',2,6]]
for(const [i,[title,k,t]] of plans.entries()) {
  const {owner,id:classId}=rooms[k],task=tasks[t]
  const slug=task.code.toLowerCase()+'-'+k
  const pid=await once(slug,async()=> (await owner.call('problems',{...initialProblem,title:task.title,slug,statement:task.statement,status:'PRIVATE',languages:['cpp','py'],tests:task.tests})).id)
  const open=Date.now()+(i===8?7*day:3000)
  await once('aid'+i,async()=> (await owner.call('assignments',{...initialAssignment,classId,title,status:'ASSIGNED',open,due:open+30*day,rank:true,live:true,items:[{pid,max:10}]})).id)
}
await wait(3500)
for(const [i,j,source,want] of [[1,0,tasks[0].py,'AC'],[2,0,'print(5)','WA'],[3,0,tasks[0].cpp,'AC'],[4,0,'print(1)','WA'],[0,1,tasks[1].py,'AC'],[1,2,tasks[2].py,'AC'],[1,4,tasks[3].py,'AC'],[2,5,tasks[5].py,'AC'],[1,6,tasks[7].py,'AC'],[1,7,tasks[4].py,'AC']]) {
  const [,k,t]=plans[j],slug=tasks[t].code.toLowerCase()+'-'+k
  const u=students[i],key=`job${i}-${j}`
  const id=await once(key,async()=> (await u.call(`problems/${state[slug]}/submissions`,{aid:state['aid'+j],request:randomUUID(),source,language:source.startsWith('#')?'cpp':'py'})).id)
  await once(key+'result',async()=>{
    for(let tries=0;tries<90;tries++) {
      const job=await u.call('submissions/'+id)
      if(job.status==='DONE') {
        if(job.verdict!==want)throw Error(`${key}: ${job.verdict}`)
        return {verdict:job.verdict,score:job.score}
      }
      await wait(1000)
    }
    throw Error('Chờ chấm quá lâu: '+id)
  })
}
await once('closed',async()=>{await gv.call(`assignments/${state.aid7}/close`,{publishNow:true,reason:'Kết thúc buổi thực hành'});return true})
await once('notice',async()=> (await gv.call(`classes/${state.CSLT01}/notifications`,{title:'Thực hành tuần 1',body:'Các bạn mở bài Phép cộng đầu tiên. Chạy thử với hai số nguyên trước khi nộp bài.'})).sent)
save('done',true)