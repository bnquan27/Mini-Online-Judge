import {execFileSync} from 'node:child_process'
import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const action=process.argv[2]
if(!['start','stop','setup','seed'].includes(action))throw Error('Dùng setup, start, stop hoặc seed')
const env={...process.env,DOCKER_CONTEXT:'desktop-linux',APP_PORT:'3047',LOCAL_DEMO:'true',JUDGE_NAMESPACE:'mjfilm'}
for(const k of ['DEMO_PASSWORD','CPP_IMAGE','PY_IMAGE','TOOLS_IMAGE','DOCKER_HOST','COMPOSE_PROFILES','COMPOSE_FILE'])delete env[k]
const docker=(args,read=false)=>execFileSync('docker',['--context','desktop-linux',...args],{env,encoding:'utf8',stdio:read?['ignore','pipe','inherit']:'inherit'})?.trim()
const compose=['compose','-p','mjfilm','-f','compose.yaml','-f','compose.film.yaml']
const sqlImage='postgres:17'
const pins=['gcc@sha256:5e927c284bf55a7dc796262e311a0703344f62f41f5621eb56843111b1d37e15','python@sha256:e7eb637a371cde6969075753238611dfda78dc9eeea4b5790708ebf4f1addee7']
const settings='.harness/film.env'
mkdirSync('.harness',{recursive:true})
if(action==='setup') {
  for(const image of [...pins,sqlImage]) {
    try {docker(['image','inspect','--format','{{.Id}}',image],true)} catch {docker(['pull',image])}
  }
  docker(['build','--target','tools','-t','mjfilm-tools:local','.'])
}
const tools=docker(['image','inspect','--format','{{.Id}}','mjfilm-tools:local'],true)
if(!/^sha256:[a-f0-9]{64}$/.test(tools))throw Error('Thiếu image tools')
writeFileSync(settings,`CPP_IMAGE=${pins[0]}\nPY_IMAGE=${pins[1]}\nTOOLS_IMAGE=${tools}\n`)
compose.push('--env-file',settings)
if(action==='stop')docker([...compose,'stop'])
else {
  if(action!=='seed')docker([...compose,'up','-d','--wait','--wait-timeout','180',...(action==='setup'?['--build']:['--no-build','--pull','never'])])
  if(docker([...compose,'port','app','3000'],true)!=='127.0.0.1:3047')throw Error('Sai cổng demo')
  if(action==='seed'||action==='setup') {
    if(!existsSync('node_modules/tsx'))throw Error('Chạy npm ci trước khi tạo dữ liệu')
    execFileSync(process.execPath,['--import','tsx','scripts/film-seed.mjs','3047'],{env,stdio:'inherit'})
  }
  console.log('http://localhost:3047/login')
}