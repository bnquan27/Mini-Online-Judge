import {closesAt} from '../shared/model'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, Plus, Search, Users } from 'lucide-react'
import {
  api,
  date,
  ClassLoad,
  Context,
  Modal,
  Missing,
  useClassQuery,
  type Data,
  Button,
  Empty,
  Heading,
  useAction,
  useApp,
  type ClassSummary,
} from './ui'

export function ClassesPage({ dashboard = false }: { dashboard?: boolean }) {
  const { classes: list = [], admin, user, base, invitationCount, requestCount, assignments, now } = useApp()
  const query = useClassQuery<ClassSummary[]>(list.length ? 'classes' : '')
  const classes = query.value ?? []
  const pending = admin ? classes.filter((c) => c.status === 'ACTIVE' && c.requestedCount) : []
  const total = pending.reduce((sum, c) => sum + (c.requestedCount ?? 0), 0)
  const [search, setSearch] = useState('')
  const [archived, showArchived] = useState(false)
  const upcoming = assignments
    .filter(
      (a) =>
        a.status === 'ASSIGNED' &&
        closesAt(a)>now && a.due > now &&
        classes.some((c) => c.id === a.classId && c.status === 'ACTIVE'),
    )
    .sort((a, b) => a.due - b.due)
  const visible = classes.filter(
    (c) =>
      (c.status === 'ARCHIVED') === archived &&
      [c.code, c.name, c.instructorName, c.semester]
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(search.trim().toLocaleLowerCase('vi')),
  )
  return (
    <>
      <Heading
        title={dashboard ? 'Chào ' + user.name : 'Lớp của tôi'}
        hint={
          admin ? 'Quản lý các lớp bạn đã tạo.' : 'Theo dõi bài thực hành và điểm theo từng lớp.'
        }
      >
        {dashboard && (
          <Link className="button" to={admin ? '/teacher/problems/new' : '/problems'}>
            <BookOpen />
            {admin ? 'Tạo đề' : 'Luyện tập ngay'}
          </Link>
        )}
        <Link className="primary" to={admin ? '/teacher/classes/new' : '/classes/discover'}>
          {admin ? <Plus /> : <Search />}
          {admin ? 'Tạo lớp' : 'Tìm lớp'}
        </Link>
      </Heading>
      <div className="stack">
        {admin && (dashboard ? classes.length > 0 : total > 0) && (
          <section className="panel stack nextWork">
            <h2>Yêu cầu chờ duyệt · {total}</h2>
            {pending.map((c) => (
              <Link key={c.id} to={base + '/classes/' + c.id + '/members?status=REQUESTED'}>
                Xem yêu cầu chờ duyệt · {c.name} ({c.requestedCount})
              </Link>
            ))}
          </section>
        )}
        {dashboard && classes.length > 0 && (
          <section className="panel stack nextWork">
            {upcoming.length ? (
              <Link to={base + '/classes/' + upcoming[0].classId + '/assignments/' + upcoming[0].id}>
                Hạn gần nhất · {date(upcoming[0].due)} · {upcoming[0].title}
              </Link>
            ) : (
              <p>Chưa có bài thực hành sắp đến hạn.</p>
            )}
          </section>
        )}
        {!admin && dashboard && (
          <div className="row">
            <Link to="/classes/invitations">Lời mời ({invitationCount || 0})</Link>
            <Link to="/classes/requests">Yêu cầu đã gửi ({requestCount || 0})</Link>
          </div>
        )}
        {list.length > 0 && !query.value ? (
          <ClassLoad {...query} />
        ) : (
          <>
            {classes.length > 0 && (
              <div className="row between">
                <div className="tabs">
                  {[false, true].map((v) => (
                    <button
                      key={String(v)}
                      className={v === archived ? 'selected' : ''}
                      aria-pressed={v === archived}
                      onClick={() => showArchived(v)}
                    >
                      {v ? 'Đã lưu trữ' : 'Đang hoạt động'}
                    </button>
                  ))}
                </div>
                <input autoComplete="off"
                  className="class-filter"
                  type="search"
                  placeholder="Tên lớp, mã hoặc giảng viên"
                  aria-label="Lọc lớp"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            )}
            {!visible.length ? (
              <Empty>
                {classes.length
                  ? 'Không có lớp phù hợp.'
                  : admin
                    ? 'Bạn chưa tạo lớp nào. Hãy tạo lớp trước khi mời sinh viên.'
                    : 'Bạn chưa tham gia lớp nào. Tìm lớp hoặc kiểm tra lời mời của bạn.'}
              </Empty>
            ) : (
              <div className="class-grid">
                {visible.map((c) => {
                  const next = upcoming.find((a) => a.classId === c.id)
                  return (
                    <Link className="panel class-card" key={c.id} to={base + '/classes/' + c.id}>
                      <div className="row between">
                        <strong>{c.code}</strong>
                        <ArrowRight size={18} />
                      </div>
                      <h2>{c.name}</h2>
                      {next && <b>Hạn gần nhất · {date(next.due)}</b>}
                      <p>
                        {c.instructorName}
                        {c.semester && ' · ' + c.semester}
                      </p>
                      <div className="row">
                        <Users size={16} />
                        {c.memberCount} sinh viên
                        {c.visibility === 'INVITE_ONLY' && ' · Chỉ theo lời mời'}
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}

export function ClassForm({ initial }: { initial: Data['classroom'] | null }) {
  const { user, refresh, base } = useApp()
  const action = useAction(),
    nav = useNavigate()
  const back = initial ? base : base + '/classes'
  const title = initial ? 'Lưu thay đổi' : 'Tạo lớp'
  return (
    <>
      <Heading title={initial ? 'Cài đặt lớp' : 'Tạo lớp'} />
      <form autoComplete="off"
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const value = (key: string) => String(fields.get(key) ?? '').trim()
          void action.run(async () => {
            const result = await api<{ id: number }>(
              initial ? 'classes/' + initial.id + '/update' : 'classes',
              {
                name: value('name'),
                code: value('code') || undefined,
                description: value('description'),
                semester: value('semester') || null,
                visibility: value('visibility'),
              },
            )
            await refresh()
            nav(initial ? back : back + '/' + result.id, { replace: true })
          })
        }}
      >
        <div>
          Chủ lớp <strong>{initial?.instructorName ?? user.name} (Bạn)</strong>
        </div>
        <label>
          Tên lớp
          <input autoComplete="off" name="name" required minLength={2} maxLength={150} defaultValue={initial?.name} />
        </label>
        <div className="pair">
          <label>
            Mã lớp
            <input autoComplete="off"
              name="code"
              required={!!initial}
              minLength={3}
              maxLength={30}
              placeholder="Để trống để tạo mã tự động"
              defaultValue={initial?.code}
            />
          </label>
          <label>
            Học kỳ
            <input autoComplete="off" name="semester" maxLength={100} defaultValue={initial?.semester ?? ''} />
          </label>
        </div>
        <label>
          Mô tả
          <textarea autoComplete="off"
            name="description"
            maxLength={2000}
            rows={4}
            defaultValue={initial?.description}
          />
        </label>
        <label>
          Quyền tham gia
          <select name="visibility" defaultValue={initial?.visibility ?? 'DISCOVERABLE'}>
            <option value="DISCOVERABLE">Cho phép tìm và xin vào lớp</option>
            <option value="INVITE_ONLY">Chỉ theo lời mời</option>
          </select>
        </label>
        {action.error}
        <div className="row">
          <Button type="submit" disabled={action.busy}>
            {title}
          </Button>
          <Link to={back}>Hủy</Link>
        </div>
      </form>
    </>
  )
}

export function ClassDetail() {
  const app = useApp(),
    { classId } = useParams()
  const valid = /^[1-9]\d*$/.test(classId || '') && Number.isSafeInteger(Number(classId))
  const result = useClassQuery<
    Pick<Data, 'attemptsUsed' | 'assignments' | 'jobs' | 'problems' | 'ranks'> & {
      classroom: NonNullable<Data['classroom']>
      users?: Data['users']
    }
  >(valid ? 'classes/' + classId : '')
  if (!valid) return <Missing />
  if (!result.value) return <ClassLoad {...result} />
  const { classroom, assignments, problems, jobs, ranks, users } = result.value
  if (classroom.id !== Number(classId)) return <Missing />
  const base = app.base + '/classes/' + classId
  const links = [
    ['', 'Tổng quan'],
    ...(app.admin ? [['members', 'Thành viên']] : []),
    ['assignments', 'Bài thực hành'],
    ['grades', 'Bảng điểm'],
    ['leaderboard', 'Xếp hạng'],
    ['notifications', 'Thông báo'],
    ...(app.admin ? [['settings', 'Cài đặt']] : []),
  ]
  return (
    <Context.Provider
      value={{
        ...app,
        base,
        assignments,
        problems: app.admin ? app.problems.filter((p) => p.ownerId === app.user.id) : problems,
        jobs,
        attemptsUsed: result.value.attemptsUsed,
        ranks,
        users: users ?? [],
        classroom,
        refresh: async () => {
          result.retry()
          await app.refresh()
        },
      }}
    >
      <Link to={app.base + '/classes'}>← Lớp của tôi</Link>
      <Heading
        title={classroom.name}
        hint={[
          classroom.code,
          classroom.semester,
          classroom.instructorName,
          classroom.status === 'ARCHIVED' ? 'Đã lưu trữ' : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      />
      <nav className="row class-links" aria-label="Điều hướng lớp">
        {links.map(([slug, text]) => (
          <NavLink key={slug} end={!slug} to={slug ? base + '/' + slug : base}>
            {text}
            {slug === 'members' && !!classroom.requestedCount && (
              <b className="badge ml-2" aria-label={classroom.requestedCount + ' yêu cầu chờ duyệt'}>
                {classroom.requestedCount}
              </b>
            )}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </Context.Provider>
  )
}
function ConfirmClassAction({ archive }: { archive: boolean }) {
  const { classroom, base, refresh } = useApp(),
    nav = useNavigate(),
    action = useAction()
  const [open, show] = useState(false)
  const title = archive ? 'Lưu trữ lớp' : 'Rời lớp'
  if (classroom?.status !== 'ACTIVE') return null
  return (
    <>
      <Button variant="outline" onClick={() => show(true)}>
        {title}
      </Button>
      {open && (
        <Modal title={title} close={() => show(false)}>
          <p>
            {classroom.name} ·{' '}
            {archive
              ? 'Lớp sẽ ngừng nhận thành viên và bài nộp mới. Lịch sử vẫn được giữ lại.'
              : 'Bạn sẽ mất quyền truy cập lớp. Lịch sử bài nộp vẫn được giữ lại.'}
          </p>
          {action.error}
          <div className="row">
            <Button
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await api('classes/' + classroom.id + (archive ? '/archive' : '/leave'), {})
                  await refresh()
                  nav(archive ? base : '/classes', { replace: true })
                })
              }
            >
              Xác nhận
            </Button>
            <Button variant="outline" onClick={() => show(false)}>
              Hủy
            </Button>
          </div>
        </Modal>
      )}
    </>
  )
}
export function ClassOverview() {
  const { classroom, admin, base, assignments } = useApp()
  if (!classroom) return <Missing />
  return (
    <div className="panel stack">
      <h2>Thông tin lớp</h2>
      {classroom.description && <p>{classroom.description}</p>}
      <p>
        {classroom.memberCount} sinh viên · {assignments.length} bài thực hành
      </p>
      <div className="row">
        <Link className="primary" to={base + '/assignments'}>
          Xem bài thực hành
        </Link>
        {admin ? (
          <Link to={base + '/members'}>Quản lý thành viên</Link>
        ) : (
          <ConfirmClassAction archive={false} />
        )}
      </div>
    </div>
  )
}
export function ClassSettings() {
  const { classroom } = useApp()
  return classroom?.status === 'ACTIVE' ? (
    <div className="stack">
      <ClassForm initial={classroom} />
      <div>
        <ConfirmClassAction archive />
      </div>
    </div>
  ) : (
    <Empty>Lớp đã lưu trữ.</Empty>
  )
}
