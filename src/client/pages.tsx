import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  CodeXml,
  Plus,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  Download,
  BookOpen,
  ChevronRight,
} from 'lucide-react'
import { phase, published, scoreText, lang, chosen, type Job, type Assignment } from '../shared/model'
import { useApp, Grid, Heading, Badge, Missing, Empty, date } from './ui'
function grade(jobs: Job[], a: Assignment, uid: number, admin: boolean) {
  const cells = a.items.map((i) => {
    const list = jobs.filter((j) => j.pid === i.pid && j.aid === a.id && (!admin || j.uid === uid))
    const job = chosen(list, a.last)
    const state = list.some((j) => ['RUNNING', 'PENDING'].includes(j.status))
      ? 'Đang chấm'
      : list.some((j) => j.verdict === 'SYSTEM_ERROR')
        ? 'Lỗi hệ thống'
        : ''
    return { job, state }
  })
  return {
    cells,
    total: cells.reduce((n, c) => n + (c.job?.score || 0), 0),
    state: [...new Set(cells.map((c) => c.state).filter(Boolean))].join(', '),
    submitted: cells.some((c) => c.job),
  }
}
export function Dashboard() {
  const { user, admin, users, problems, assignments, jobs, base } = useApp()
  const active = users.filter((u) => u.status === 'ACTIVE')
  const pending = users.filter((u) => u.status === 'PENDING').length
  const valid = jobs.filter((j) => j.score != null)
  const grades = assignments
    .filter((a) => a.status !== 'DRAFT' && (admin || published(a)))
    .flatMap((a) => (admin ? active : [user]).map((v) => grade(jobs, a, v.id, admin)))
    .filter((g) => g.submitted)
  const practice = problems.filter((p) => p.status === 'PUBLIC' && p.solved !== 'Đã giải').slice(0, 3)
  const stats = [
    [
      admin ? 'Sinh viên hoạt động' : 'Đề đã giải',
      admin ? active.length : problems.filter((p) => p.solved === 'Đã giải').length,
      admin ? 'students' : 'problems',
    ],
    [
      admin ? 'Đề trong ngân hàng' : 'Tỷ lệ đúng',
      admin
        ? problems.length
        : valid.length
          ? Math.round((valid.filter((j) => j.verdict === 'AC').length / valid.length) * 100) + '%'
          : '—',
      'problems',
    ],
    ['Lượt nộp', jobs.length, 'submissions'],
    [
      admin ? 'Điểm TB lớp' : 'Điểm trung bình',
      grades.length ? scoreText(grades.reduce((s, g) => s + g.total, 0) / grades.length) : '—',
      'grades',
    ],
  ] as const
  const open = assignments
    .filter((a) => ['Đang mở', 'Nộp muộn', 'Sắp mở'].includes(phase(a)))
    .sort((a, b) => a.due - b.due)
  return (
    <>
      <Heading title={admin ? 'Tổng quan lớp học' : 'Tiến độ học tập'}>
        <Link className="primary" to={base + (admin ? '/assignments/new' : '/problems')}>
          {admin ? <Plus /> : <CodeXml />}
          {admin ? 'Giao bài' : 'Luyện tập'}
        </Link>
      </Heading>
      <div className="stats">
        {stats.map(([label, value, url]) => (
          <Link key={label} to={base + '/' + url}>
            <div>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          </Link>
        ))}
      </div>
      {admin && pending > 0 && (
        <Link className="notice row" to="/teacher/students">
          {pending} yêu cầu chờ duyệt <ArrowRight />
        </Link>
      )}
      <div className="dash">
        <section className="panel">
          <div className="row between">
            <h2>Bài thực hành</h2>
            <Link to={base + '/assignments'}>
              Xem tất cả <ChevronRight />
            </Link>
          </div>
          {open.slice(0, 5).map((a) => {
            const count = admin
                ? active.filter((v) => jobs.some((j) => j.aid === a.id && j.uid === v.id)).length
                : a.items.filter((i) => jobs.some((j) => j.aid === a.id && j.pid === i.pid)).length,
              total = admin ? active.length : a.items.length
            return (
              <Link
                className="entry"
                key={a.id}
                to={base + (admin ? '/grades/' : '/assignments/') + a.id}
              >
                <div className="row between">
                  <b>{a.title}</b>
                  <Badge value={phase(a)} />
                </div>
                <progress max={total || 1} value={count} />
                <small>
                  {count} / {total} đã nộp · Hạn {date(a.due)}
                </small>
              </Link>
            )
          })}
          {!open.length && (
            <div className="practiceStart">
              <p>Chưa có bài thực hành đang mở</p>
              {admin ? (
                <Link to="/teacher/problems/new">
                  <Plus />
                  Tạo đề mới
                </Link>
              ) : (
                practice.length > 0 && (
                  <>
                    <h3>Đề luyện tập chưa giải</h3>
                    {practice.map((p) => (
                      <Link className="entry row between" key={p.id} to={'/problems/' + p.id}>
                        <div>
                          <b>{p.title}</b>
                          <small>{p.tags}</small>
                        </div>
                        <Badge value={p.difficulty} />
                      </Link>
                    ))}
                  </>
                )
              )}
            </div>
          )}
        </section>
        <section className="panel">
          <div className="row between">
            <h2>Bài nộp gần đây</h2>
            <Link to={base + '/submissions'}>
              Xem tất cả <ChevronRight />
            </Link>
          </div>
          {jobs.slice(0, 6).map((j) => (
            <Link className="entry row between" key={j.id} to={'/submissions/' + j.id}>
              <div>
                <b>{j.title}</b>
                <small>
                  {admin ? j.name + ' · ' : ''}
                  {date(j.created)}
                </small>
              </div>
              <Verdict j={j} />
            </Link>
          ))}
          {!jobs.length && (
            <div className="noHistory">
              <BookOpen />
              <h3>Chưa có bài nộp</h3>
              <p>
                {admin
                  ? 'Bài nộp của lớp sẽ xuất hiện ở đây.'
                  : 'Chọn một đề, chạy thử mã rồi nhấn Nộp bài để lưu kết quả.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
export function Problems() {
  const { admin, problems, base } = useApp(),
    nav = useNavigate()
  const url = (id: number) => base + '/problems/' + id + (admin ? '/edit' : '')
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
          <Link className="primary" to="/teacher/problems/new">
            <Plus />
            Tạo đề
          </Link>
        )}
      </Heading>
      <Grid
        className="problemGrid"
        items={problems.filter((p) => admin || p.status === 'PUBLIC')}
        columns={['Trạng thái', 'Tên đề', 'Độ khó', 'Chủ đề', 'Tỷ lệ AC', '']}
        search={(p) => p.title + p.slug + p.tags}
        filters={{ 'Độ khó': (p) => p.difficulty, 'Trạng thái': (p) => (admin ? p.status : p.solved!) }}
        action={(p) => nav(url(p.id))}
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
          <Link to={url(p.id)}>
            {p.id}. {p.title}
          </Link>,
          <Badge value={p.difficulty} />,
          p.tags,
          p.rate == null ? '' : p.rate + '%',
          <ChevronRight />,
        ]}
      />
    </>
  )
}
export function Verdict({ j }: { j: Job }) {
  return <Badge value={j.verdict || (j.status === 'PENDING' ? 'QUEUED' : j.status)} />
}
export function HistoryPage() {
  const { jobs, admin, assignments } = useApp()
  return (
    <>
      <Heading title="Bài nộp" hint="Lịch sử nộp bài · Giờ Việt Nam (UTC+7)" />
      <Grid
        items={jobs}
        search={(j) => j.title + (j.name || '')}
        filters={{
          'Kết quả': (j) => j.verdict || (j.status === 'PENDING' ? 'QUEUED' : j.status),
          'Ngôn ngữ': (j) => lang(j.language),
          'Ngữ cảnh': (j) => assignments.find((a) => a.id === j.aid)?.title || 'Luyện tập',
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
  const { assignments, base, admin } = useApp(),
    { id } = useParams()
  const a = assignments.find((a) => a.id === Number(id))
  if (id && !a) return <Missing />
  if (!a)
    return (
      <>
        <Heading title="Bài thực hành" hint="Thời gian theo giờ Việt Nam (UTC+7)">
          {admin && (
            <Link className="primary" to={base + '/assignments/new'}>
              <Plus />
              Tạo bài thực hành
            </Link>
          )}
        </Heading>
        <Grid
          items={assignments}
          search={(x) => x.title}
          filters={{ 'Trạng thái': (x) => phase(x) }}
          columns={['Tên bài', 'Trạng thái', 'Mở lúc', 'Hạn nộp', '']}
          render={(x) => [
            <Link to={base + '/assignments/' + x.id}>{x.title}</Link>,
            <Badge value={phase(x)} />,
            date(x.open),
            date(x.due),
            admin ? <Link to={base + '/assignments/' + x.id + '/edit'}>Chỉnh sửa</Link> : null,
          ]}
        />
      </>
    )
  return <AssignmentDetail a={a} />
}
export function AssignmentDetail({ a, onBack }: { a: Assignment; onBack?: () => void }) {
  const { base, admin, problems, jobs } = useApp()
  const { id } = a
  const closed = ['Đã đóng', 'Lưu trữ'].includes(phase(a))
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
        hint={(a.open ? date(a.open) : 'Chưa đặt giờ mở') + ' – ' +
          (a.due ? date(a.due) : 'Chưa đặt hạn nộp') + ' (UTC+7)'}
      >
        <Badge value={onBack ? 'Đang mở' : phase(a)} />
        {admin && !onBack && <Link to={base + '/assignments/' + id + '/edit'}>Chỉnh sửa</Link>}
        {!onBack && a.status !== 'DRAFT' && (admin || published(a)) && (
          <Link className="primary" to={base + '/grades/' + id}>
            Bảng điểm
          </Link>
        )}
      </Heading>
      <div className="notice mb-4">
        {a.last ? 'Lấy lần cuối' : 'Lấy điểm cao nhất'} · {a.limit || 'Không giới hạn'} lượt mỗi đề ·{' '}
        {a.delay ? 'Công bố sau khi đóng' : 'Công bố ngay'}
        {a.end > 0 && ' · Nộp muộn đến ' + date(a.end) + ' (phạt ' + a.penalty + '%)'}
      </div>
      <Grid
        items={a.items}
        columns={['Đề bài', 'Ngôn ngữ', 'Điểm tối đa', 'Lượt đã nộp', '']}
        empty={onBack ? 'Chưa chọn đề cho bài thực hành.' : 'Đề sẽ hiển thị khi bài mở.'}
        render={(i) => {
          const p = problems.find((p) => p.id === i.pid)
          return [
            p?.title || 'Đề #' + i.pid,
            i.language ? lang(i.language) : p?.languages.map(lang).join(' / ') || '—',
            scoreText(i.max),
            onBack ? 0 : jobs.filter((j) => j.aid === a.id && j.pid === i.pid && j.verdict !== 'SYSTEM_ERROR').length,
            onBack ? (
              <button disabled><BookOpen />Làm bài</button>
            ) : p && p.status !== 'ARCHIVED' && (!closed || a.review) && a.status !== 'ARCHIVED' ? (
              <Link to={admin ? '/problems/' + p.id : '/assignments/' + id + '/problems/' + p.id}>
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
export function Grades() {
  const { id } = useParams(),
    { assignments, admin, users, user, jobs, problems, base } = useApp()
  const list = assignments.filter((a) => a.status !== 'DRAFT' && (admin || published(a)))
  const a = id ? list.find((a) => a.id === Number(id)) : list[0]
  if (!a)
    return (
      <Empty>
        Chưa có bảng điểm được công bố.<Link to={base + '/assignments'}>Bài thực hành</Link>
      </Empty>
    )
  const rows = (admin ? users.filter((u) => ['ACTIVE', 'LOCKED'].includes(u.status)) : [user]).map(
    (u) => ({ ...u, ...grade(jobs, a, u.id, admin) }),
  )
  const columns = [
    'MSSV',
    'Họ tên',
    ...a.items.map((i) => problems.find((p) => p.id === i.pid)?.title || '#' + i.pid),
    'Tổng',
    'Trạng thái',
  ]
  const temp = rows.some((r) => r.state) || Date.now() < (a.end || a.due)
  async function download() {
    const Excel = await import('exceljs')
    const book = new Excel.Workbook(),
      sheet = book.addWorksheet('Bảng điểm')
    sheet.addRow([a!.title, temp ? 'Tạm thời' : 'Đã chấm', date(Date.now()) + ' UTC+7'])
    sheet.addRow(columns)
    rows.forEach((r) =>
      sheet.addRow([
        r.code,
        r.name,
        ...r.cells.map((c) => (c.job?.score == null ? null : Number(c.job.score.toFixed(2)))),
        r.state && !r.submitted ? null : Number(r.total.toFixed(2)),
        r.state || (!r.submitted ? 'Chưa nộp' : 'Đã chấm'),
      ]),
    )
    sheet.columns.forEach((c) => {
      c.width = 24
      if (Number(c.number) > 2) c.numFmt = '0.##'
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
          temp ? 'Tạm thời · Bài còn mở hoặc đang xử lý' : a.last ? 'Lấy lần cuối' : 'Lấy điểm cao nhất'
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
        items={rows}
        columns={columns}
        search={(r) => r.code + r.name}
        render={(r) => [
          r.code,
          r.name,
          ...r.cells.map((c) => (
            <>
              {c.job ? <Link to={'/submissions/' + c.job.id}>{scoreText(c.job.score)}</Link> : '—'}
              <small>{c.state}</small>
            </>
          )),
          r.state && !r.submitted ? '—' : scoreText(r.total),
          r.state || (r.submitted ? 'Đã chấm' : 'Chưa nộp'),
        ]}
      />
    </>
  )
}
export function Rank() {
  const { ranks, assignments } = useApp(),
    [params, set] = useSearchParams()
  const key = params.get('rank') || '0',
    a = assignments.find((x) => x.id === Number(key))
  return (
    <>
      <Heading title="Xếp hạng" hint="Thành tích của sinh viên đang hoạt động" />
      <div className="row mb-4">
        {Object.keys(ranks).map((k) => (
          <button key={k} className={k === key ? 'selected' : ''} onClick={() => set({ rank: k })}>
            {assignments.find((x) => x.id === Number(k))?.title || 'Luyện tập'}
          </button>
        ))}
      </div>
      <Grid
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
