import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import './catalog.css'
import type { ClassGradeRow } from '../shared/classes'
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import {
  BookOpen,
  Plus,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  Download,
  ChevronRight,
} from 'lucide-react'
import { closesAt, phase, published, scoreText, lang, type Job, type Assignment } from '../shared/model'
import { serverTime, ClassLoad, useClassQuery, useApp, Grid, Heading, Badge, Missing, Empty, date } from './ui'
function ProblemTitle({ id, title, to }: { id: number; title: string; to: string }) {
  const { search } = useLocation()
  const [expanded, toggle] = useState(false)
  const [clipped, setClipped] = useState(false)
  const link = useRef<HTMLAnchorElement>(null)
  useLayoutEffect(() => {
    const el = link.current!
    const mobile = window.matchMedia('(max-width: 767px)')
    function measure() {
      const needsToggle = mobile.matches && (el.classList.contains('shortTitle')
        ? el.scrollHeight > el.clientHeight
        : el.scrollHeight > 2 * parseFloat(getComputedStyle(el).lineHeight) + 1)
      setClipped(needsToggle)
      if (!needsToggle) toggle(false)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    mobile.addEventListener('change', measure)
    measure()
    return () => {
      observer.disconnect()
      mobile.removeEventListener('change', measure)
    }
  }, [title])
  return (
    <>
      <Link ref={link} className={expanded ? '' : 'shortTitle'} to={to} state={{ catalogSearch: search }}>
        {id}. {title}
      </Link>
      {clipped && (
        <button
          className="expandTitle"
          aria-expanded={expanded}
          onClick={(e) => {
            e.stopPropagation()
            toggle(!expanded)
          }}
        >
          {expanded ? 'Thu gọn' : 'Xem đủ tên đề'}
          <span className="sr-only"> #{id}</span>
        </button>
      )}
    </>
  )
}
export function Problems() {
  const { admin, problems, user, classes } = useApp(),
    nav = useNavigate()
  const { search, state } = useLocation()
  const savedLink = useRef<HTMLAnchorElement>(null)
  const navigation = useNavigationType()
  const saved = problems.find((p) => p.id === state?.savedId && p.ownerId === user.id)
  useLayoutEffect(() => {
    if (!admin) return
    const key = 'catalog:' + user.id
    if (navigation === 'REPLACE' && savedLink.current) {
      savedLink.current.focus({ preventScroll: true })
      savedLink.current.scrollIntoView({ block: 'center' })
    } else if (sessionStorage.getItem(key) === search) {
      window.scrollTo(0, Number(sessionStorage.getItem(key + ':scroll')))
    }
    return () => {
      sessionStorage.setItem(key, search)
      sessionStorage.setItem(key + ':scroll', String(window.scrollY))
    }
  }, [admin, user.id, search, navigation, saved?.id])
  const classNames = new Map(
    (classes ?? [])
      .filter((c) => c.status === 'ACTIVE' && (!admin || c.ownerId == null || c.ownerId === user.id))
      .map((c) => [String(c.id), c.code + ' · ' + c.name]),
  )
  const items = problems
    .filter((p) => admin ? p.ownerId === user.id : p.status === 'PUBLIC' && p.practiceAllowed === true)
    .map((p) => ({
      ...p,
      author: p.authorName || (admin ? user.name : 'Chưa có thông tin'),
      sources: (p.classIds ?? []).map(String).filter((id) => classNames.has(id)),
    }))
  const url = (problem: (typeof problems)[number]) =>
    admin && problem.ownerId === user.id
      ? '/teacher/problems/' + problem.id + '/edit'
      : '/problems/' + problem.id
  return (
    <>
      <Heading
        title="Ngân hàng đề"
        hint={
          admin
            ? 'Quản lý nội dung, bộ test và quyền hiển thị.'
            : 'Luyện tập tự do, không tính vào điểm lớp.'
        }
      >
        {admin && (
          <Link className="primary" to="/teacher/problems/new" state={{ catalogSearch: search }}>
            <Plus />
            Tạo đề
          </Link>
        )}
      </Heading>
      {saved && (
        <p className="notice mb-4">
          Đã lưu · <Link ref={savedLink} className="wrap-anywhere" to={url(saved)} state={{ catalogSearch: search }}>Mở đề #{saved.id} · {saved.title}</Link>
        </p>
      )}
      <Grid
        className="problemGrid"
        items={items}
        columns={['Trạng thái', 'Tên đề', 'Độ khó', 'Chủ đề', 'Tỷ lệ AC']}
        search={(p) => [p.title, p.slug, p.tags, p.author, ...p.sources.map((id) => classNames.get(id))].join(' ')}
        filters={{
          'Độ khó': (p) => p.difficulty,
          'Trạng thái': (p) => (admin ? p.status : p.solved!),
          'Lớp': (p) => p.sources.length ? p.sources : ['none'],
          'Tác giả': (p) => p.author,
        }}
        filterLabels={{
          'Lớp': (id) => classNames.get(id) ?? 'Chưa gán',
          'Tác giả': (name) => name,
        }}
        action={(p) => nav(url(p), { state: { catalogSearch: search } })}
        render={(p) => [
          admin ? (
            <Badge value={p.status} />
          ) : (
            <span className="row">
              {p.solved === 'Đã giải' ? (
                <CheckCircle2 color="var(--green)" />
              ) : p.solved === 'Đã thử' ? (
                <CircleDot />
              ) : (
                <CircleDashed />
              )}
              {p.solved}
            </span>
          ),
          <>
            <ProblemTitle key={p.id} id={p.id} title={p.title} to={url(p)} />
            <small className="problemMeta">Tác giả: {p.author}</small>
            <small className="problemMeta">Lớp: {p.sources.map((id) => classNames.get(id)).join(', ') || 'Chưa gán'}</small>
          </>,
          <Badge value={p.difficulty} />,
          p.tags,
          <span className="row between">
            {p.rate == null ? <span className="muted">Chưa đủ dữ liệu</span> : p.rate + '%'}
            <ChevronRight aria-hidden="true" />
          </span>,
        ]}
      />
    </>
  )
}
export function Verdict({ j }: { j: Job }) {
  return <Badge value={j.verdict || (j.status === 'PENDING' ? 'QUEUED' : j.status)} />
}
export function HistoryPage() {
  const { jobs, admin, assignments, classes } = useApp()
  const classNames = new Map(classes?.map((c) => [c.id, c.name]))
  const sources = new Map(assignments.map((a) => [
    String(a.id),
    '#' + a.id + ' · ' + (classNames.get(a.classId) || 'Lớp #' + a.classId) + ' · ' + a.title,
  ]))
  sources.set('practice', 'Luyện tập')
  return (
    <>
      <Heading title="Bài nộp" hint="Lịch sử nộp bài · Giờ Việt Nam (UTC+7)" />
      <Grid
        className="compactGrid historyGrid"
        items={jobs}
        empty={jobs.length ? 'Không có bài nộp phù hợp. Hãy thử bộ lọc khác.' : admin?'Chưa có sinh viên nộp bài.':'Chưa có bài nộp. Mở một đề trong lớp hoặc Luyện tập và chọn Nộp bài.'}
        searchId={(j) => j.id}
        search={(j) => j.title + (j.name || '')}
        filters={{
          'Kết quả': (j) => j.verdict || (j.status === 'PENDING' ? 'QUEUED' : j.status),
          'Ngôn ngữ': (j) => lang(j.language),
          'Nguồn bài': (j) => j.aid ? String(j.aid) : 'practice',
        }}
        filterLabels={{
          'Nguồn bài': (id) => sources.get(id) ?? 'Bài thực hành #' + id,
        }}
        columns={[
          'Mã',
          'Đề bài',
          ...(admin ? ['Sinh viên'] : []),
          'Thời gian',
          'Ngôn ngữ',
          'Kết quả',
          'Điểm',
        ]}
        render={(j) => [
          <Link to={'/submissions/' + j.id}>#{j.id}</Link>,
          j.title,
          ...(admin ? [j.name] : []),
          date(j.created) + (j.late ? ' · Muộn' : ''),
          lang(j.language),
          <Verdict j={j} />,
          scoreText(j.score),
        ]}
      />
    </>
  )
}
export function Assignments() {
  const { assignments, base, admin, classroom, now } = useApp(),
    { id } = useParams()
  const editable = admin && classroom?.status === 'ACTIVE'
  const a = assignments.find((a) => a.id === Number(id))
  if (id && !a) return <Missing />
  if (!a)
    return (
      <>
        <Heading title="Bài thực hành" hint="Thời gian theo giờ Việt Nam (UTC+7)">
          {editable && (
            <Link className="primary" to={base + '/assignments/new'}>
              <Plus />
              Tạo bài thực hành
            </Link>
          )}
        </Heading>
        <Grid
          className="compactGrid assignmentList"
          items={assignments}
          search={(x) => x.title}
          filters={{ 'Trạng thái': (x) => phase(x,now) }}
          columns={['Tên bài', 'Trạng thái', 'Mở lúc', 'Hạn nộp', '']}
          render={(x) => [
            <Link to={base + '/assignments/' + x.id}>{x.title}</Link>,
            <Badge value={phase(x,now)} />,
            date(x.open),
            date(x.due),
            editable ? <Link to={base + '/assignments/' + x.id + '/edit'}>Chỉnh sửa</Link> : null,
          ]}
        />
      </>
    )
  return <AssignmentDetail a={a} />
}
export function AssignmentDetail({ a, onBack }: { a: Assignment; onBack?: () => void }) {
  const app = useApp()
  const { base, admin, problems, attemptsUsed, classroom, now } = app
  const next = Math.min(...[a.open, a.due, closesAt(a), a.publishAt ?? 0].filter(t => t > now))
  const refreshVisible = useEffectEvent(() => {
    if (!document.hidden) void app.refresh()
  })
  const received = app.received
  useEffect(() => {
    if (admin || onBack || a.status !== 'ASSIGNED') return
    const refresh = () => refreshVisible()
    const delay = next - serverTime({now, received})
    const timer = delay < 2147483000 ? window.setTimeout(refresh, Math.max(0, delay) + 50) : undefined
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [next, now, received, admin, onBack, a.status])
  const { id } = a
  const closed = ['Đã đóng', 'Lưu trữ'].includes(phase(a,now))
  return (
    <>
      {onBack && (
        <div className="row between mb-4">
          <b>Xem trước khi sinh viên mở bài</b>
          <button onClick={onBack}>Tiếp tục chỉnh sửa</button>
        </div>
      )}
      <Heading
        title={a.title || 'Bài thực hành chưa đặt tên'}
        hint={
          (a.open ? date(a.open) : 'Chưa đặt giờ mở') +
          ' – ' +
          (a.due ? date(a.due) : 'Chưa đặt hạn nộp') +
          ' (UTC+7)'
        }
      >
        <Badge value={onBack ? 'Đang mở' : phase(a,now)} />
        {admin && classroom?.status === 'ACTIVE' && !onBack && (
          <Link to={base + '/assignments/' + id + '/edit'}>Chỉnh sửa</Link>
        )}
        {!onBack && a.status !== 'DRAFT' && (admin || published(a,now)) && (
          <Link className="primary" to={base + '/grades/' + id}>
            Bảng điểm
          </Link>
        )}
      </Heading>
      <div className="notice mb-4">
        {a.last ? 'Lấy lần cuối' : 'Lấy điểm cao nhất'} · {a.limit || 'Không giới hạn'} lượt mỗi đề ·{' '}
        {a.delay ? a.publishAt ? 'Công bố lúc '+date(a.publishAt) : 'Công bố sau khi đóng' : 'Công bố ngay'}
        {!!a.closedAt && <p>Đã đóng lúc {date(a.closedAt)}{a.closeReason && ' · '+a.closeReason}</p>}
        {a.end > 0 && ' · Nộp muộn đến ' + date(a.end) + ' (phạt ' + a.penalty + '%)'}
      </div>
      <Grid
        className="compactGrid assignmentGrid"
        items={a.items}
        columns={['Đề bài', 'Ngôn ngữ', 'Điểm tối đa', 'Lượt đã nộp', '']}
        empty={onBack ? 'Chưa chọn đề cho bài thực hành.' : 'Đề sẽ hiển thị khi bài mở.'}
        render={(i) => {
          const p = problems.find((p) => p.id === i.pid)
          return [
            p?.title || 'Đề #' + i.pid,
            i.language ? lang(i.language) : p?.languages.map(lang).join(' / ') || '—',
            scoreText(i.max),
            onBack ? 0 : (attemptsUsed[a.id]?.[i.pid] ?? 0),
            onBack ? (
              <button disabled>
                <BookOpen />
                Làm bài
              </button>
            ) : p && p.status !== 'ARCHIVED' && (!closed || a.review) && a.status !== 'ARCHIVED' ? (
              <Link state={admin ? { assignmentId: id, classId: a.classId } : undefined} to={admin ? '/problems/' + p.id : '/assignments/' + id + '/problems/' + p.id}>
                <BookOpen />
                {closed || admin ? 'Xem đề' : 'Làm bài'}
              </Link>
            ) : null,
          ]
        }}
      />
    </>
  )
}
function gradeStatus(items: ClassGradeRow['items']) {
  const statuses = items.map((item) => item.latestStatus)
  if (statuses.includes('SYSTEM_ERROR')) return 'Lỗi hệ thống'
  if (statuses.includes('RUNNING') || statuses.includes('PENDING')) return 'Đang chấm'
  return statuses.includes('GRADED') ? 'Đã chấm' : 'Chưa nộp'
}

export function Grades() {
  const { id } = useParams(),
    { assignments, admin, user, problems, base, classroom, now, jobs } = useApp()
  const grades = useClassQuery<ClassGradeRow[]>('classes/' + classroom!.id + '/grades')
  if (!grades.value) return <ClassLoad {...grades} />
  const list = assignments.filter((a) => a.status !== 'DRAFT' && (admin || published(a, now)))
  const a = id ? list.find((a) => a.id === Number(id)) : list[0]
  if (!a)
    return (
      <Empty>
        Chưa có bảng điểm được công bố.<Link to={base + '/assignments'}>Bài thực hành</Link>
      </Empty>
    )
  const rows = grades.value
    .filter((r) => r.assignmentId === a.id && (admin || r.studentId === user.id))
    .map((r) => ({
      ...r,
      cells: a.items.map((item) => r.items.find((c) => c.pid === item.pid)),
      status: gradeStatus(r.items),
    }))
  const columns = [
    'MSSV',
    'Họ tên',
    ...a.items.map((i) => problems.find((p) => p.id === i.pid)?.title || '#' + i.pid),
    'Tổng',
    'Trạng thái',
  ]
  const temp =
    now < closesAt(a) ||
    rows.some((r) => r.status === 'Đang chấm' || r.status === 'Lỗi hệ thống')
  async function download() {
    const Excel = await import('exceljs')
    const book = new Excel.Workbook(),
      sheet = book.addWorksheet('Bảng điểm')
    sheet.addRow([a!.title, temp ? 'Tạm thời' : 'Đã chấm', date(Date.now()) + ' UTC+7'])
    sheet.addRow([...columns.slice(0, -1), 'Trạng thái lượt mới nhất'])
    sheet.getCell(2, columns.length).note =
      'Trạng thái tổng hợp từ lượt mới nhất của từng đề. Lượt tính điểm có thể khác theo chính sách ' +
      (a!.last ? 'Lần cuối.' : 'Cao nhất.')
    sheet.getCell(2, columns.length - 1).note =
      'Tổng tính từ điểm chưa làm tròn của từng đề. Các ô hiển thị tối đa hai chữ số thập phân.'
    rows.forEach((r) =>
      sheet.addRow([
        r.code,
        r.name,
        ...r.cells.map((c) =>
          c?.submissionId == null || c.score == null ? null : Number(c.score.toFixed(2)),
        ),
        r.total == null ? null : Number(r.total.toFixed(2)),
        r.status,
      ]),
    )
    sheet.columns.forEach((c) => {
      c.width = 24
    })
    sheet.eachRow((row,i)=>{
      if(i>2)row.eachCell(cell=>{if(typeof cell.value==='number') cell.numFmt=Number.isInteger(cell.value)?'0':'0.##'})
    })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]))
    link.download = 'diem-' + a!.id + '.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  return (
    <>
      <Heading
        title="Bảng điểm"
        hint={
          temp
            ? 'Tạm thời · Bài còn mở hoặc có lượt chưa chấm xong'
            : a.last
              ? 'Lấy lần cuối'
              : 'Lấy điểm cao nhất'
        }
      >
        {admin && (
          <button className="primary" onClick={download}>
            <Download />
            Xuất Excel
          </button>
        )}
      </Heading>
      <div className="row mb-4">
        {list.map((x) => (
          <Link key={x.id} className={x === a ? 'selected' : ''} to={base + '/grades/' + x.id}>
            {x.title}
          </Link>
        ))}
      </div>
      <Grid
        className="compactGrid gradeGrid"
        items={rows}
        columns={columns}
        search={(r) => r.code + r.name}
        render={(r) => [
          r.code,
          r.name,
          ...r.cells.map((c,index) => (
            <>
              {c?.submissionId ? (
                <Link to={'/submissions/' + c.submissionId}>{scoreText(c.score)} · {a.last ? 'Lần cuối' : 'Cao nhất'} #{c.submissionId}</Link>
              ) : (
                '—'
              )}
              {jobs
                .filter(
                  (j) =>
                    j.aid === a.id &&
                    j.pid === a.items[index].pid &&
                    j.kind === 'SUBMIT' &&
                    j.status !== 'HELD' &&
                    j.id !== c?.submissionId &&
                    (j.uid === r.studentId || (!admin && j.uid === undefined && r.studentId === user.id)),
                )
                .map((j) => (
                  <Link key={j.id} to={'/submissions/' + j.id}>
                    Lượt khác #{j.id}{j.verdict && ' · ' + j.verdict}
                  </Link>
                ))}
            </>
          )),
          scoreText(r.total),
          r.status,
        ]}
      />
    </>
  )
}
export function Rank() {
  const { ranks: practice, assignments, classroom } = useApp(),
    [params, set] = useSearchParams()
  const result = useClassQuery<typeof practice>(
    classroom ? 'classes/' + classroom.id + '/ranking' : '',
  )
  if (classroom && !result.value) return <ClassLoad {...result} />
  const ranks = classroom
    ? Object.fromEntries(
        Object.entries(result.value!).filter(([k]) => assignments.some((a) => a.id === Number(k))),
      )
    : { '0': practice['0'] || [] }
  const keys = Object.keys(ranks)
  if (!keys.length) return <Empty>Chưa có xếp hạng được công bố.</Empty>
  const key = keys.find((k) => k === params.get('rank')) ?? keys[0],
    a = assignments.find((x) => x.id === Number(key))
  return (
    <>
      <Heading title="Xếp hạng" hint="Thành tích của sinh viên đang hoạt động" />
      <div className="row mb-4">
        {keys.map((k) => (
          <button
            key={k}
            aria-pressed={k === key}
            className={k === key ? 'selected' : ''}
            onClick={() => set({ rank: k })}
          >
            {assignments.find((x) => x.id === Number(k))?.title || 'Luyện tập'}
          </button>
        ))}
      </div>
      <Grid
        className="compactGrid"
        items={ranks[key] || []}
        columns={['Hạng', 'Sinh viên', a ? 'Tổng điểm' : 'Đề đã giải', a ? 'Trọn điểm' : 'Đề khó']}
        search={a?.anonymous ? undefined : (r) => r.name}
        render={(r) => [
          r.rank <= 3 ? <Badge value={'Top ' + r.rank} /> : r.rank,
          r.name + (r.self ? ' (Bạn)' : ''),
          scoreText(r.values[0]),
          r.values[1],
        ]}
      />
    </>
  )
}
