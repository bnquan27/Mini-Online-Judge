import { multiplier, servers, type Language } from '../shared/languages'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { Link, useParams, useNavigate, useLocation } from 'react-router-dom'
import type { LspAvailability } from './completions'
import { PanelGroup, Panel, PanelResizeHandle, type ImperativePanelHandle } from 'react-resizable-panels'
import {
  Play,
  Send,
  ChevronLeft,
  RotateCcw,
  Settings2,
  Maximize,
  Copy,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Terminal,
  LoaderCircle,
  CodeXml,
  Check,
} from 'lucide-react'
import {
  labels,
  lang,
  closesAt, phase,
  scoreChange,
  scoreText,
  type Job,
  type Assignment,
  type Problem,
} from '../shared/model'
import { confirmAction } from './dialogs'
import { api, serverTime, useApp, Missing, Modal, Button, date, useAction } from './ui'
import { Statement } from './markdown'
import { Verdict } from './pages'
import Editor from './editor'
type Detail = Job & { total: number; time: number; custom: boolean }
const defaultFont = 13
function testVerdict(code: string) {
  const description = code === 'AC' ? 'Đúng đáp án' : labels[code]
  return description ? code + ' · ' + description : code
}
function useJob(id?: number) {
  const { refresh, jobs } = useApp(),
    [job, set] = useState<Detail>(),
    [error, err] = useState(''),
    [version, retry] = useState(0)
  const released = jobs.find((j) => j.id === id)?.status !== 'HELD'
  useEffect(() => {
    let active = true,
      timer: number,
      delay = 500
    set(undefined)
    err('')
    async function poll() {
      try {
        const j = await api<Detail>('submissions/' + id)
        if (!active) return
        set(j)
        if (['PENDING', 'RUNNING'].includes(j.status)) {
          timer = window.setTimeout(poll, delay)
          delay = Math.min(2000, delay * 2)
        } else void refresh()
      } catch (e) {
        if (active) {
          set(undefined)
          err((e as Error).message)
          void refresh()
        }
      }
    }
    if (id) void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [id, version, released])
  return {
    job: job?.id === id ? job : undefined,
    failure: error && (
      <div role="alert">
        {error}
        <button onClick={() => retry(version + 1)}>Thử lại</button>
      </div>
    ),
  }
}
function Results({ j }: { j: Detail }) {
  const { jobs, offline } = useApp()
  const [clock, tick] = useState(Date.now())
  useEffect(() => {
    if (j.status !== 'PENDING') return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [j.status])
  const elapsed = Math.max(0, Math.floor((clock - j.created) / 1000))
  if (j.status === 'HELD') return <p>Đã nhận bài #{j.id}. Kết quả được công bố sau hạn cuối.</p>
  if (j.status !== 'DONE')
    return (
      <div className="row">
        <LoaderCircle className="animate-spin" />
        {j.progress || 'Đang chờ chấm · ' + elapsed + ' giây'}
        {elapsed >= 20 && !j.progress && ' · Máy chấm đang bận hoặc ngoại tuyến.'}
      </div>
    )
  const change = scoreChange(j, jobs)
  return (
    <div className="stack">
      <div className="row">
        {j.custom && j.verdict === 'AC' ? <b>Đã chạy xong</b> : j.verdict==='RE' && j.language==='py' && [j.output,...j.results.filter(r=>!r.hidden).map(r=>r.error)].some(s=>s && /^(SyntaxError|IndentationError|TabError):/m.test(s))?<b>Lỗi cú pháp Python</b> : <Verdict j={j} />}
        {j.verdict === 'SYSTEM_ERROR' ? (
          offline ? 'Bản xem trước chưa kết nối máy chấm. Hãy dùng bản có máy chấm để chạy hoặc nộp bài.'
            : j.kind === 'RUN' ? `${lang(j.language)}: Máy chấm gặp sự cố. Bạn có thể chạy lại.`
            : `${lang(j.language)}: Máy chấm gặp sự cố. Lượt này không được tính vào số lần nộp.`
        ) : j.custom && j.verdict !== 'CE' ? (
          <span>Không so đáp án</span>
        ) : (
          <>
            {j.verdict === 'CE' ? (
              <span>Chưa chạy kiểm thử</span>
            ) : (
              <span>
                {j.results.filter((r) => r.verdict === 'AC').length} / {j.total} test đạt
              </span>
            )}
            {j.score != null && (
              <b>
                {scoreText(j.score)} / {scoreText(j.maximum)} điểm {j.late && ' · Đã trừ ' + j.penalty + '%'}
              </b>
            )}
          </>
        )}
      </div>
      {j.output && <pre>{j.output}</pre>}
      {change != null && (
        <p>
          {change === 0
            ? 'Bằng điểm tốt nhất trước đó'
            : (change > 0 ? '+' : '') + scoreText(change) + ' điểm so với điểm tốt nhất trước đó'}
        </p>
      )}
      {j.results.map((r) =>
        r.hidden ? (
          <small key={r.index}>
            #{r.index} · Test ẩn · {testVerdict(r.verdict)}
          </small>
        ) : (
          <details key={r.index} open={j.kind === 'RUN' || r.verdict !== 'AC'}>
            <summary>
              #{r.index} · {j.custom && r.verdict === 'AC' ? 'AC · Đã thực thi' : testVerdict(r.verdict)} ·{' '}
              {r.ms} ms {r.kb ? ' · Đỉnh RAM tích lũy của container (gồm biên dịch) ' + r.kb + ' KiB' : ''}{' '}
              {r.verdict === 'TLE' && ' · Giới hạn ' + j.time * multiplier(j.language) + ' ms'}
            </summary>
            <div className="diff">
              {[r.input, r.expected, r.stdout].map((s, i) =>
                i === 1 && j.custom ? null : (
                  <div key={i}>
                    {['Dữ liệu vào', 'Kết quả mong đợi', 'Kết quả thực tế'][i]}
                    <pre>{s || '(rỗng)'}</pre>
                  </div>
                ),
              )}
            </div>
            {r.error && <pre>{r.error}</pre>}
          </details>
        ),
      )}
    </div>
  )
}
function canOpenProblem(
  p: Problem,
  userId: number,
  admin: boolean,
  aid: number | undefined,
  a: Assignment | undefined, now:number,
) {
  if (p.status === 'ARCHIVED') return false
  if (aid === undefined)
    return admin ? p.ownerId === userId : p.status === 'PUBLIC' && p.practiceAllowed === true
  return a?.id === aid && a.status === 'ASSIGNED' && a.open <= now &&
    a.items.some((item) => item.pid === p.id) && (phase(a,now) !== 'Đã đóng' || a.review)
}

function DetailView({ id, toggle }: { id: number; toggle: ReactNode }) {
  const { job: j, failure } = useJob(id),
    { base, admin, user, problems, assignments, now } = useApp(),
    nav = useNavigate()
  if (!j)
    return (
      <div className="empty">
        {failure || 'Đang tải…'}
        <Link to={base + '/submissions'}>Về lịch sử</Link>
      </div>
    )
  const problem = problems.find((p) => p.id === j.pid)
  const assignment = assignments.find((a) => a.id === j.aid)
  const path = (j.aid ? '/assignments/' + j.aid : '') + '/problems/' + j.pid
  return (
    <div className="detail">
      <header>
        <Link to={base + '/submissions'}>
          <ChevronLeft />
          Bài nộp
        </Link>
        <b>
          #{id} · {j.title}
        </b>
        <div className="grow" />
        {toggle}
      </header>
      <div className="pair">
        <section className="panel stack">
          <h2>{j.title}</h2>
          <small>
            {j.name} · {date(j.created)} · {lang(j.language)}
          </small>
          {failure}
          <Results j={j} />
        </section>
        <section className="panel flex flex-col">
          <div className="row tools">
            <button onClick={() => navigator.clipboard.writeText(j.source)}>
              <Copy />
              Sao chép
            </button>
            {(!admin || j.uid === user.id) && problem &&
              canOpenProblem(problem, user.id, admin, j.aid ?? undefined, assignment, now) && (
              <button
                onClick={async () => {
                  if (await confirmAction('Thay bản nháp bằng mã đã nộp?'))
                    nav(path, {
                      state: { source: j.source, language: j.language },
                    })
                }}
              >
                Mở trong trình soạn thảo
              </button>
            )}
          </div>
          <Editor value={j.source} language={j.language} />
        </section>
      </div>
    </div>
  )
}
export default function Workspace({ toggle }: { toggle: ReactNode }) {
  const { pid, aid, sid } = useParams(),
    { problems, assignments, admin, user, now } = useApp()
  if (sid) return <DetailView id={+sid} toggle={toggle} />
  const p = problems.find((p) => p.id === Number(pid)),
    a = assignments.find((a) => a.id === Number(aid))
  if (!p || !canOpenProblem(p, user.id, admin, aid === undefined ? undefined : Number(aid), a, now))
    return <Missing />
  const required = a?.items.find((i) => i.pid === p.id)?.language
  const languages = required ? [required] : p.languages
  return <Solve key={[aid, pid, ...languages].join('.')} p={{ ...p, languages }} a={a} toggle={toggle} />
}
function Solve({ p, a, toggle }: { p: Problem; a?: Assignment; toggle: ReactNode }) {
  const app=useApp()
  const { base, user, jobs, assignments, refresh, admin, offline, attemptsUsed } = app
  const { state } = useLocation()
  const origin = admin && !a && Number.isSafeInteger(state?.assignmentId) && Number.isSafeInteger(state?.classId)
    ? assignments.find(x => x.id === state.assignmentId && x.classId === state.classId && x.items.some(i => i.pid === p.id))
    : undefined
  const [availability, setAvailability] = useState<LspAvailability>('initializing')
  const key = ['judge', user.id, a?.id || 0, p.id].join('.')
  const restored = p.languages.includes(history.state?.usr?.language) ? history.state.usr : undefined
  const [language, choose] = useState<Language>(
    () => p.languages.find((l) => l === (restored?.language || localStorage[key])) || p.languages[0],
  )
  const draft = key + '.' + language
  const [code, change] = useState<string>(() => restored?.source ?? localStorage[draft] ?? p[language])
  const mine = jobs.filter(
    (j) => j.pid === p.id && j.aid === (a?.id || null) && (!admin || j.uid === user.id),
  )
  const [jobId, track] = useState<number | undefined>(
    () => Number(sessionStorage[key]) || mine.find((j) => ['RUNNING', 'PENDING'].includes(j.status))?.id,
  )
  const { job, failure } = useJob(jobId)
  const [saved, save] = useState(true),
    [historyTab, hist] = useState(false),
    [result, view] = useState(!!jobId),
    [index, select] = useState(0),
    [inputs, edit] = useState([...p.tests.filter((t) => t.sample).map((t) => t.input), ''])
  const samples = p.tests.filter((t) => t.sample)
  const prefKey = 'judge.editor.' + user.id
  const [vim, setVim] = useState(() => localStorage[prefKey + '.vim'] === 'true')
  const [lsp, setLsp] = useState(() => localStorage[prefKey + '.lsp'] !== 'false' && !offline)
  function preference(name: 'vim' | 'lsp', enabled: boolean) {
    if (name === 'vim') setVim(enabled)
    else setLsp(enabled)
    try {
      localStorage.setItem(prefKey + '.' + name, String(enabled))
    } catch {}
  }
  const original = samples[index]
  const checking = original?.input === inputs[index]
  const [draftInfo, showDraftInfo] = useState(false)
  const [settings, modal] = useState(false),
    [font, size] = useState(defaultFont),
    [tab, indent] = useState(4),
    [accessible, access] = useState(false)
  const [width, resize] = useState(innerWidth),
    [mobilePage, page] = useState(0),
    [collapsed, fold] = useState(width >= 768 && width < 1024 && !jobId),
    panel = useRef<ImperativePanelHandle>(null)
  const [, tick] = useState(0)
  const now=serverTime(app)
  const { run, error, busy } = useAction()
  const mobile = width < 768
  const locked = width < 1024
  const pending = busy || (!!jobId && !failure && (!job || ['PENDING', 'RUNNING'].includes(job.status)))
  const remaining = a?.limit ? a.limit - (attemptsUsed[a.id]?.[p.id] ?? 0) : Infinity
  const previewAttempt =
    offline && a?.limit
      ? 'Bài nộp tạm giữ một lượt khi chờ chấm. Hệ thống sẽ hoàn lượt nếu máy chấm báo lỗi.'
      : ''
  const late = !!a && now >= a.due,
    closed = !!a && now >= closesAt(a)
  const associated = assignments.find(
    (x) => x.items.some((i) => i.pid === p.id) && ['Đang mở', 'Nộp muộn'].includes(phase(x,now)),
  )
  const request = useRef({ body: '', id: '' })
  useEffect(() => {
    try {
      localStorage[draft] = code
      localStorage[key] = language
      save(true)
    } catch {
      save(false)
    }
  }, [code, draft, language])
  useEffect(() => {
    if (history.state?.usr) history.replaceState({ ...history.state, usr: null }, '')
    const update = () => resize(innerWidth),
      timer = setInterval(() => tick(Date.now()), 1000)
    window.addEventListener('resize', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('resize', update)
    }
  }, [])
  async function send(submit: boolean) {
    if (document.querySelector('[role="dialog"]')) return
    if (pending || closed || (submit && remaining <= 0) || !code.trim()) return
    if (
      submit &&
      (late || remaining === 1 || previewAttempt) &&
      !(await confirmAction(
        (previewAttempt ? 'Chế độ xem thử chưa kết nối máy chấm. ' + previewAttempt + ' ' : '') +
          (late ? 'Nộp muộn bị trừ ' + a!.penalty + '%. ' : '') +
          (remaining === 1 ? 'Đây là lượt cuối. ' : '') +
          'Xác nhận nộp bài?',
      ))
    )
      return
    page(2)
    view(true)
    panel.current?.expand()
    fold(false)
    run(async () => {
      const path = 'problems/' + p.id + (submit ? '/submissions' : '/run')
      const body = {
        source: code,
        language,
        aid: a?.id,
        confirmLast: remaining === 1,
        confirmLate: late,
        ...(submit ? {} : checking ? { sample: index } : { input: inputs[index] }),
      }
      const signature = path + JSON.stringify(body)
      if (request.current.body !== signature) request.current = { body: signature, id: crypto.randomUUID() }
      const { id } = await api<{ id: number }>(path, {
        ...body,
        request: request.current.id,
      })
      request.current.body = ''
      track(id)
      sessionStorage[key] = String(id)
      await refresh()
    })
  }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['Enter', 'Quote'].includes(e.code)) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && !settings && !draftInfo) send(e.code === 'Enter')
      }
    }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  })
  const actions = (
    <div className="row actions">
      <button title="Ctrl + '" disabled={pending || closed || !code.trim()} onClick={() => send(false)}>
        <Play />
        Chạy thử <kbd aria-hidden="true">Ctrl + '</kbd>
      </button>
      <Button
        title="Ctrl + Enter"
        disabled={pending || closed || remaining <= 0 || !code.trim()}
        onClick={() => send(true)}
      >
        {pending ? <LoaderCircle className="animate-spin" /> : <Send />}Nộp bài{' '}
        <kbd aria-hidden="true">Ctrl + Enter</kbd>
      </Button>
    </div>
  )
  const preview = offline && (
    <small className="notice">
      Chế độ xem thử · Chưa kết nối máy chấm. Bạn có thể soạn mã. Hãy liên hệ giảng viên khi cần chấm bài.{' '}
      {previewAttempt}
    </small>
  )
  const description = (
    <section className="pane">
      {!mobile && (
        <div className="tabs">
          <button
            aria-pressed={!historyTab}
            className={!historyTab ? 'active' : ''}
            onClick={() => hist(false)}
          >
            <FileText />
            Đề bài
          </button>
          <button aria-pressed={historyTab} className={historyTab ? 'active' : ''} onClick={() => hist(true)}>
            <History />
            Lịch sử
          </button>
        </div>
      )}
      <div className="scroll">
        {!a && associated && !admin && (
          <Link className="notice" to={'/assignments/' + associated.id + '/problems/' + p.id}>
            Luyện tập không tính điểm. Mở {associated.title}
          </Link>
        )}
        {historyTab ? (
          mine.length ? (
            mine.map((j) => (
              <Link className="entry row between" key={j.id} to={'/submissions/' + j.id}>
                {date(j.created)} · {lang(j.language)} <Verdict j={j} />
              </Link>
            ))
          ) : (
            'Chưa có bài nộp.'
          )
        ) : (
          <Statement p={p} />
        )}
      </div>
    </section>
  )
  const editor = (
    <section className="pane">
      <div className="tabs">
        <CodeXml />
        <select
          aria-label="Ngôn ngữ"
          disabled={p.languages.length === 1}
          title={p.languages.length === 1 ? 'Ngôn ngữ do giảng viên chỉ định' : 'Ngôn ngữ'}
          value={language}
          onChange={async (e) => {
            const l = e.target.value as Language
            if (!saved && !(await confirmAction('Bản nháp chưa được lưu. Đổi ngôn ngữ sẽ mất mã hiện tại. Tiếp tục?')))
              return
            choose(l)
            change(localStorage[key + '.' + l] ?? p[l])
          }}
        >
          {p.languages.map((l) => (
            <option key={l} value={l}>
              {lang(l)}
            </option>
          ))}
        </select>
        <div className="grow">
          {saved && (
            <small role="status" aria-label="Đã lưu">
              <button
                className="draftSaved"
                aria-label="Đã lưu, xem nơi lưu bản nháp"
                aria-haspopup="dialog"
                title="Bản nháp chỉ lưu trên trình duyệt này"
                onClick={() => showDraftInfo(true)}
              >
                <Check aria-hidden="true" />
                Đã lưu
              </button>
            </small>
          )}
        </div>
        <button title="Sao chép" onClick={() => navigator.clipboard.writeText(code)}>
          <Copy />
        </button>
        <button title="Cài đặt" onClick={() => modal(true)}>
          <Settings2 />
        </button>
        <button
          title="Khôi phục mã mẫu"
          onClick={async () => {
            if (await confirmAction('Thay bản nháp bằng mã mẫu?')) change(p[language])
          }}
        >
          <RotateCcw />
        </button>
        <button
          title="Toàn màn hình"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          <Maximize />
        </button>
      </div>
      <small role="status" aria-label="Trạng thái gợi ý mã" style={{ padding: '2px 12px' }}>
        {!lsp ? 'Đã tắt gợi ý' : {
          initializing: 'Đang khởi tạo gợi ý…', ready: 'Gợi ý sẵn sàng', empty: 'Không có gợi ý',
          timeout: 'Gợi ý chưa sẵn sàng · Ctrl + Space để thử lại',
          unavailable: 'Gợi ý tạm ngưng · Ctrl + Space để thử lại',
        }[availability]}
      </small>
      <Editor
        value={code}
        language={language}
        change={change}
        font={font}
        tab={tab}
        accessible={accessible}
        vim={vim}
        lsp={lsp}
        onLsp={setAvailability}
      />
    </section>
  )
  const bottom = (
    <section className="pane">
      <div className="tabs">
        <Terminal />
        {['Test case', 'Kết quả'].map((s, i) => (
          <button
            key={s}
            aria-pressed={Number(result) === i}
            className={Number(result) === i ? 'active' : ''}
            onClick={() => {
              view(!!i)
              panel.current?.expand()
            }}
          >
            {s}
          </button>
        ))}
        <div className="grow" />
        {!mobile && (
          <button
            title="Thu gọn kết quả"
            onClick={() => (collapsed ? panel.current?.expand() : panel.current?.collapse())}
          >
            {collapsed ? <ChevronUp /> : <ChevronDown />}
          </button>
        )}
      </div>
      <div className="scroll" aria-live="polite">
        {error}
        {failure}
        {result ? (
          <>
            {job && !error && !busy && (
              <>
                {(job.source !== code || job.language !== language) && (
                  <p className="notice">Kết quả thuộc phiên bản mã trước.</p>
                )}
                <Results j={job} />
                {job.kind === 'SUBMIT' && (
                  <Link className="mt-3" to={'/submissions/' + job.id}>
                    Xem bài nộp #{job.id}
                  </Link>
                )}
                {!offline && !closed && job.verdict === 'SYSTEM_ERROR' && (
                  <button onClick={() => send(job.kind === 'SUBMIT')}>Thử lại</button>
                )}
              </>
            )}
            {(!job || busy) && !error && !failure && (pending ? 'Đang gửi…' : 'Chạy thử để xem kết quả.')}
          </>
        ) : (
          <div className="stack">
            <div className="row">
              {inputs.map((_, i) => (
                <button
                  key={i}
                  aria-pressed={index === i}
                  className={index === i ? 'selected' : ''}
                  onClick={() => select(i)}
                >
                  {i === samples.length
                    ? '+ Tùy chỉnh'
                    : 'Mẫu ' + (i + 1) + (samples[i].input === inputs[i] ? '' : ' đã sửa')}
                </button>
              ))}
            </div>
            {!checking && (
              <div className="row between">
                <span>Không so đáp án</span>
                {original && (
                  <button onClick={() => edit(inputs.map((x, i) => (i === index ? original.input : x)))}>
                    <RotateCcw />
                    Khôi phục mẫu
                  </button>
                )}
              </div>
            )}
            <label>
              Input
              <textarea autoComplete="off"
                rows={3}
                value={inputs[index]}
                onChange={(e) => edit(inputs.map((x, i) => (i === index ? e.target.value : x)))}
              />
            </label>
            {checking && (
              <label>
                Output mong đợi<pre>{original.expected}</pre>
              </label>
            )}
          </div>
        )}
      </div>
    </section>
  )
  if (closed && !a?.review) return <Missing />
  return (
    <>
      <header>
        <Link to={origin ? `/teacher/classes/${origin.classId}/assignments/${origin.id}` : base + (a ? '/assignments/' + a.id : '/problems')}>
          <ChevronLeft />
          {origin?.title || a?.title || (admin ? 'Ngân hàng đề' : 'Luyện tập')}
        </Link>
        {a && (
          <small>
            {closed
              ? 'Đã đóng'
              : (late ? 'Muộn −' + a.penalty + '%' : 'Hạn') +
                ' · ' +
                date(late ? a.end : a.due) +
                ' UTC+7 · ' +
                Math.ceil(((a.end && late ? a.end : a.due) - now) / 60000) +
                ' phút'}{' '}
            · {remaining === Infinity ? 'Không giới hạn lượt nộp' : 'Còn ' + remaining + ' lượt nộp'}
          </small>
        )}
        <div className="grow" />
        {toggle}
        {!mobile && actions}
      </header>
      {!mobile && preview}
      {!saved && (
        <div role="alert" className="row between">
          <span>Lưu thất bại. Hãy sao chép mã trước khi rời trang.</span>
          <button onClick={() => navigator.clipboard.writeText(code)}>
            <Copy />
            Sao chép mã
          </button>
        </div>
      )}
      {mobile ? (
        <>
          <div className="tabs">
            {['Đề bài', 'Mã nguồn', 'Kiểm thử', 'Lịch sử'].map((t, i) => (
              <button
                key={i}
                aria-pressed={i === (mobilePage === 0 && historyTab ? 3 : mobilePage)}
                className={i === (mobilePage === 0 && historyTab ? 3 : mobilePage) ? 'active' : ''}
                onClick={() => {
                  hist(i === 3)
                  page(i === 3 ? 0 : i)
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {[description, editor, bottom][mobilePage]}
          {preview}
          {actions}
        </>
      ) : (
        <div className="splits">
          <PanelGroup direction="horizontal">
            <Panel defaultSize={45} minSize={25}>
              {description}
            </Panel>
            <PanelResizeHandle
              aria-label="Đề bài và mã nguồn"
              aria-orientation="vertical"
              disabled={locked}
              aria-disabled={locked}
              tabIndex={locked ? -1 : 0}
            />
            <Panel minSize={32}>
              <PanelGroup direction="vertical">
                <Panel minSize={18}>{editor}</Panel>
                <PanelResizeHandle aria-label="Mã nguồn và kiểm thử" aria-orientation="horizontal" />
                <Panel
                  ref={panel}
                  defaultSize={collapsed ? 7 : 38}
                  collapsible
                  collapsedSize={7}
                  minSize={20}
                  onCollapse={() => fold(true)}
                  onExpand={() => fold(false)}
                >
                  {bottom}
                </Panel>
              </PanelGroup>
            </Panel>
          </PanelGroup>
        </div>
      )}
      {draftInfo && (
        <Modal title="Nơi lưu bản nháp" close={() => showDraftInfo(false)}>
          <p>Bản nháp chỉ lưu trên trình duyệt này và không đồng bộ sang thiết bị khác.</p>
          <p>Hãy sao chép mã trước khi đổi thiết bị hoặc xóa dữ liệu trang web.</p>
        </Modal>
      )}
      {settings && (
        <Modal title="Cài đặt trình soạn thảo" close={() => modal(false)}>
          <label>
            Cỡ chữ {font} px (mặc định {defaultFont} px)
            <input type="range" min={11} max={24} value={font} onChange={(e) => size(+e.target.value)} />
          </label>
          <label>
            Tab
            <select value={tab} onChange={(e) => indent(+e.target.value)}>
              <option>2</option>
              <option>4</option>
              <option>8</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={vim} onChange={(e) => preference('vim', e.target.checked)} />
            Chế độ Vim
          </label>
          <small>Di chuyển bằng h j k l, nhấn i để nhập, Esc để về Normal và v để chọn.</small>
          <label>
            <input
              type="checkbox"
              checked={lsp}
              disabled={offline}
              onChange={(e) => preference('lsp', e.target.checked)}
            />
            Gợi ý mã từ LSP
          </label>
          <small>
            {offline
              ? 'Gợi ý mã từ máy chủ không khả dụng trong chế độ xem thử.'
              : `Ctrl + Space để gợi ý. Bản nháp được gửi tới ${servers[language]} trên máy chủ Mini Online Judge.`}
          </small>
          <label>
            <input type="checkbox" checked={accessible} onChange={(e) => access(e.target.checked)} />
            Hỗ trợ trình đọc màn hình
          </label>
        </Modal>
      )}
    </>
  )
}
