import { existsSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { syntax } from './shared/languages.ts'
import Fastify from 'fastify'
import { spawn } from 'node:child_process'
import { createMessageConnection, StreamMessageReader, StreamMessageWriter } from 'vscode-jsonrpc/node.js'

const server = Fastify({ bodyLimit: 512 * 1024 })
const sessions = new Map()

const clang = [
  'clangd',
  '--background-index=false',
  '--clang-tidy=false',
  '--header-insertion=never',
  '--sync',
  '--limit-results=250',
  '--log=error',
]
const ts = ['typescript-language-server', '--stdio']
const commands = {
  cpp: clang,
  c: clang,
  py: ['/app/node_modules/.bin/pyright-langserver', '--stdio'],
  go: ['gopls', 'serve'],
  rs: ['rust-analyzer'],
  cs: ['/opt/csharp/csharp-ls'],
  js: ts,
  ts,
  java: [
    '/opt/jdtls/bin/jdtls',
    '--jvm-arg=-Xms64m',
    '--jvm-arg=-Xmx512m',
    '--jvm-arg=-XX:ActiveProcessorCount=2',
  ],
}

const probes = {
  cpp: '#include <vector>\nvoid f(std::vector<int> v){ v.size',
  c: 'struct S{int value;}; void f(struct S v){ v.val',
  py: 'v = []\nv.clear',
  rs: 'fn main(){ let s = String::new(); s.len',
  go: 'package main\nimport "fmt"\nfunc main(){fmt.Print',
  java: 'class Main { void f(String s){ s.length',
  cs: 'class Program { void F(string s){ s.Length',
  js: 'const v = [1]; v.map',
  ts: 'const v: number[] = [1]; v.map',
}

function create(key, language) {
  const [command, ...args] = commands[language]
  const dir = mkdtempSync('/tmp/lsp-')
  const cwd = dir + '/project'
  mkdirSync(cwd)
  const rootUri = 'file://' + cwd
  const file = language === 'java' ? 'Main.java' : language === 'cs' ? 'Main.cs' : 'main.' + language
  const uri = rootUri + '/' + file
  const write = (name, text) => writeFileSync(cwd + '/' + name, text)
  if (language === 'cpp') write('.clangd', 'Index:\n  StandardLibrary: No\n')
  if (language === 'java') args.push('-data', dir + '/workspace', '-configuration', dir + '/config')
  if (language === 'go') write('go.mod', 'module judge\n\ngo 1.23\n')
  if (language === 'cs')
    write(
      'Main.csproj',
      '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net8.0</TargetFramework><OutputType>Exe</OutputType></PropertyGroup></Project>',
    )
  if (language === 'rs')
    write(
      'Cargo.toml',
      '[package]\nname="judge"\nversion="0.1.0"\nedition="2021"\n[[bin]]\nname="judge"\npath="main.rs"\n',
    )
  if (language === 'ts' || language === 'js')
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {
          allowJs: true,
          target: 'ES2022',
          typeRoots: ['/usr/local/lib/node_modules/@types'],
        },
      }),
    )
  write(file, language === 'cs' ? probes.cs : '')
  const child = spawn(command, args, {
    cwd,
    detached: true,
    env: {
      ...process.env,
      HOME: dir,
      GOPROXY: 'off',
      CARGO_NET_OFFLINE: 'true',
      RAYON_NUM_THREADS: '2',
      DOTNET_PROCESSOR_COUNT: '2',
    },
  })
  child.stderr.resume()
  child.once('error', close)
  const rpc = createMessageConnection(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin),
  )
  let version = 0
  let timer
  const signal = Promise.withResolvers()
  function close() {
    if (sessions.get(key)?.close !== close) return
    signal.resolve('closed')
    clearTimeout(timer)
    sessions.delete(key)
    rpc.dispose()
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {}
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 2 })
  }
  child.once('exit', () => {
    if (sessions.get(key)?.close === close) close()
  })
  rpc.onRequest('workspace/configuration', ({ items }) => items.map(() => ({})))
  rpc.onRequest('client/registerCapability', () => null)
  rpc.onRequest('window/workDoneProgress/create', () => null)
  rpc.onRequest('workspace/workspaceFolders', () => [{ uri: rootUri, name: 'judge' }])
  if (language === 'rs')
    rpc.onNotification('experimental/serverStatus', (status) => {
      if (status.quiescent) signal.resolve('serverStatus')
    })
  if (language === 'java')
    rpc.onNotification('language/status', (status) => {
      if (status.type === 'ServiceReady') signal.resolve('ServiceReady')
    })
  if (language === 'cs')
    rpc.onNotification('textDocument/publishDiagnostics', (status) => {
      if (status.uri === uri) signal.resolve('diagnostics')
    })
  rpc.listen()
  const ready = rpc
    .sendRequest('initialize', {
      processId: process.pid,
      rootUri,
      rootPath: cwd,
      workspaceFolders: [{ uri: rootUri, name: 'judge' }],
      capabilities: {
        experimental: { serverStatusNotification: true },
        textDocument: { completion: { completionItem: { snippetSupport: false } } },
      },
      initializationOptions:
        language === 'java'
          ? { settings: { java: { completion: { maxResults: 250 } } } }
          : commands[language] === ts
            ? { tsserver: { path: '/usr/local/lib/node_modules/typescript/lib/tsserver.js' } }
            : commands[language] === clang
              ? { fallbackFlags: [language === 'cpp' ? '-std=c++17' : '-std=c17'] }
              : language === 'rs'
                ? {
                    checkOnSave: false,
                    procMacro: { enable: false },
                    cargo: { sysrootQueryMetadata: 'none', buildScripts: { enable: false } },
                  }
                : {},
    })
    .then(() => rpc.sendNotification('initialized', {}))
  ready.catch(() => {})
  let queue = Promise.resolve()
  let open = false
  let pending = 0
  let warmup
  let readyBy = 'initialize'
  const needsSignal = ['rs', 'cs', 'java'].includes(language)
  if (needsSignal) signal.promise.then(reason => { readyBy = reason })
  const session = {
    close,
    get busy() {
      return pending > 0
    },
    get cached() {
      return !open
    },
    run(body) {
      if (warmup && !body.prepare) {
        const task = warmup
        warmup = undefined
        task.body = body
        return task.result
      }
      clearTimeout(timer)
      const task = { body }
      if (!pending && !open && body.prepare) warmup = task
      pending++
      const next = queue.then(async () => {
        await ready
        if (warmup === task) warmup = undefined
        if (!task.body.prepare) return complete(task.body)
        if (open) return
        const source = probes[language]
        const lines = source.split('\n')
        return complete({ source, line: lines.length - 1, character: lines.at(-1).length })
      })
      task.result = next
      queue = next.catch(() => {})
      return next.finally(() => {
        pending--
        if (!pending && sessions.get(key) === session) timer = setTimeout(release, 90000)
      })
    },
    get readyBy() {
      return readyBy
    },
  }
  function release() {
    if (open) {
      open = false
      void rpc.sendNotification('textDocument/didClose', { textDocument: { uri } }).catch(close)
    }
    timer = setTimeout(close, 510000)
  }
  return session
  async function complete({ source, line, character }) {
    const textDocument = { uri, version: ++version }
    if (!open)
      await rpc.sendNotification('textDocument/didOpen', {
        textDocument: {
          ...textDocument,
          languageId: syntax[language],
          text: source,
        },
      })
    else
      await rpc.sendNotification('textDocument/didChange', {
        textDocument,
        contentChanges: [{ text: source }],
      })
    open = true
    if (version === 1 && needsSignal) {
      const loading =
        language === 'cs'
          ? rpc.onNotification('window/showMessage', ({ message }) => {
              if (message.includes('loading project')) {
                loading.dispose()
                void rpc
                  .sendNotification('textDocument/didChange', {
                    textDocument: { uri, version: ++version },
                    contentChanges: [{ text: source }],
                  })
                  .catch(close)
              }
            })
          : null
      const deadline = Promise.withResolvers()
      const fallback = setTimeout(() => deadline.resolve('timeout'), 15000)
      readyBy = await Promise.race([signal.promise, deadline.promise])
      loading?.dispose()
      clearTimeout(fallback)
    }
    const result = await rpc.sendRequest('textDocument/completion', {
      textDocument: { uri },
      position: { line, character },
    })
    const matches = Array.isArray(result) ? result : result?.items || []
    const currentLine = commands[language] === ts ? source.split('\n')[line] : ''
    return matches.slice(0, 250).map((item) => {
      const text = item.textEdit?.newText || item.insertText || item.label.trim()
      const start = (item.textEdit?.range || item.textEdit?.insert)?.start
      const dot =
        commands[language] === ts &&
        start?.line === line &&
        text.startsWith('.') &&
        currentLine[start.character] === '.'
      return {
        start: dot ? { ...start, character: start.character + 1 } : start,
        label: item.label.trim(),
        detail: item.detail,
        kind: item.kind,
        text: dot ? text.slice(1) : text,
      }
    })
  }
}

function pressure() {
  if (!existsSync('/sys/fs/cgroup/memory.current')) return false
  const current = Number(readFileSync('/sys/fs/cgroup/memory.current', 'utf8'))
  const limit = Number(readFileSync('/sys/fs/cgroup/memory.max', 'utf8'))
  const reclaimable = Number(
    readFileSync('/sys/fs/cgroup/memory.stat', 'utf8').match(/^inactive_file (\d+)/m)?.[1] ?? 0,
  )
  return current - reclaimable > limit * 0.78
}
function evict() {
  const idle = [...sessions.values()].filter((s) => !s.busy)
  const victim = idle.find((s) => s.cached) ?? idle[0]
  victim?.close()
  return !!victim
}
setInterval(() => {
  if (sessions.size && pressure()) evict()
}, 5000).unref()
server.post('/', async (req, reply) => {
  const { uid, language, prepare } = req.body
  if (!Object.hasOwn(commands, language)) throw Error('Unknown language')
  const key = uid + ':' + language
  let session = sessions.get(key)
  const reused = !!session
  const reopened = session?.cached && !session.busy
  if (!session) {
    if ((sessions.size >= 10 || pressure()) && !evict()) return reply.code(503).send()
    session = create(key, language)
  }
  sessions.delete(key)
  sessions.set(key, session)
  const timeout = setTimeout(session.close, 30000)
  try {
    const matches = await session.run(req.body)
    if (sessions.get(key) !== session) return reply.code(503).send()
    if (!prepare) return matches
    const { readyBy } = session
    return { ready: readyBy !== 'timeout' && readyBy !== 'closed', reused, reopened: !!reopened, readyBy }
  } catch (error) {
    session.close()
    throw error
  } finally {
    clearTimeout(timeout)
  }
})
await server.listen({ host: '0.0.0.0', port: 3100 })
