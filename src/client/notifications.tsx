import { useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { invitationTitle, type Notice } from '../shared/model'
import { api, ClassLoad, date, Heading, useApp, useAction, useClassQuery } from './ui'

const filters = {
  all: 'Tất cả',
  unread: 'Chưa đọc',
  class: 'Lớp học',
  assignment: 'Bài thực hành',
  grade: 'Điểm',
  system: 'Hệ thống',
}

type Inbox = { items: Notice[]; total: number; unread: number }

function preview({ body, announcement }: Notice, limit: number) {
  const start = announcement ? body.indexOf('\n') + 1 : 0
  let count = 0
  for (const word of body.slice(start).matchAll(/\S+/gu)) {
    if (++count > limit) return body.slice(0, start + word.index).trimEnd() + '...'
  }
  return body
}

function NoticeBody({ notice }: { notice: Notice }) {
  const [expanded, setExpanded] = useState(false)
  const text = preview(notice, 200)
  return (
    <>
      <p className="whitespace-pre-wrap break-words">{expanded ? notice.body : text}</p>
      {text !== notice.body && (
        <div>
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Thu gọn' : 'Xem thêm'}
          </button>
        </div>
      )}
    </>
  )
}

export function NotificationBell() {
  const { admin, refresh, classes, base, unreadCount } = useApp()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)
  const query = useClassQuery<Inbox>(open ? 'notifications?page=' + page + '&filter=all' : '')
  const { run, busy, error } = useAction()
  const data = query.value
  const count = (open ? data?.unread : undefined) ?? unreadCount ?? 0
  const room = pathname.match(/^\/teacher\/classes\/(\d+)(?:\/|$)/)?.[1]
  useEffect(() => {
    panel.current?.hidePopover()
  }, [pathname])
  function read(id?: number) {
    run(async () => {
      await api('notifications/' + (id ? id + '/read' : 'read-all'), {})
      query.retry()
      await refresh()
    })
  }
  return (
    <>
      <button
        className="noticeBell"
        popoverTarget="inbox"
        title="Thông báo"
        aria-label={count ? 'Thông báo, ' + count + ' chưa đọc' : 'Thông báo'}
      >
        <Bell />
        {count > 0 && <b>{count > 99 ? '99+' : count}</b>}
      </button>
      <div
        id="inbox"
        ref={panel}
        popover="auto"
        aria-label="Hộp thông báo"
        onToggle={(e) => {
          const visible = e.currentTarget.matches(':popover-open')
          setOpen(visible)
          if (!visible) setPage(1)
        }}
      >
        {open && (
          <>
            <div className="row between noticeBar">
              <strong>Thông báo</strong>
              {count > 0 && (
                <button disabled={busy} onClick={() => read()}>
                  Đánh dấu tất cả đã đọc
                </button>
              )}
            </div>
            {error}
            {!data ? (
              <ClassLoad {...query} />
            ) : (
              <div className="noticeList">
                {!data.items.length && <p className="noticeBar">Bạn chưa có thông báo.</p>}
                {data.items.map((n) => (
                  <article key={n.id} className={n.read ? '' : 'unreadNotice'}>
                    <button type="button" disabled={busy || n.read} onClick={() => read(n.id)}>
                      <small>
                        {n.read ? 'Đã đọc' : 'Chưa đọc'} · {date(n.created)}
                      </small>
                      <strong>{n.title}</strong>
                      <span>{preview(n, 100)}</span>
                    </button>
                    {n.classId &&
                      (admin || (n.announcement && classes?.some((c) => c.id === n.classId))) && (
                        <Link
                          onClick={() => panel.current?.hidePopover()}
                          to={base + '/classes/' + n.classId + '/notifications'}
                        >
                          Xem trong lớp
                        </Link>
                      )}
                    {!admin && isInvitation(n) && (
                      <Link to="/classes/invitations">Xem lời mời còn hiệu lực</Link>
                    )}
                  </article>
                ))}
              </div>
            )}
            <div className="row between noticeBar">
              <Link
                onClick={() => panel.current?.hidePopover()}
                to={
                  !admin
                    ? '/notifications'
                    : room
                      ? '/teacher/classes/' + room + '/notifications'
                      : '/teacher/classes'
                }
              >
                {!admin
                  ? 'Xem tất cả thông báo'
                  : room
                    ? 'Thông báo của lớp'
                    : 'Chọn lớp để gửi thông báo'}
              </Link>
              {data && data.total > 20 && (
                <div className="row">
                  <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                    Trước
                  </button>
                  <button disabled={page * 20 >= data.total} onClick={() => setPage(page + 1)}>
                    Sau
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  )
}

function isInvitation(n: Notice) {
  return !n.announcement && n.category === 'class' && n.title === invitationTitle
}

function Composer({ id, sent }: { id: number; sent: () => void }) {
  const { run, busy, error, clearError } = useAction()
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState('')
  return (
    <>
      {result && <p role="status">{result}</p>}
      {open ? (
        <form autoComplete="off"
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const title = String(form.get('title')).trim()
            const body = String(form.get('body')).trim()
            if (!title || !body) return setResult('Vui lòng nhập tiêu đề và nội dung.')
            setResult('')
            run(async () => {
              const { sent: count } = await api<{ sent: number }>(
                'classes/' + id + '/notifications',
                { title, body },
              )
              if (!count) setResult('Đã lưu thông báo. Lớp chưa có sinh viên đang hoạt động.')
              setOpen(false)
              sent()
            })
          }}
        >
          <h2>Tạo thông báo</h2>
          <p>Thông báo sẽ được gửi đến tất cả sinh viên đang hoạt động trong lớp này.</p>
          <label>
            Tiêu đề
            <input autoComplete="off" autoFocus name="title" maxLength={150} required />
          </label>
          <label>
            Nội dung
            <textarea autoComplete="off" name="body" rows={4} maxLength={4000} required />
          </label>
          {error}
          <div className="row">
            <button className="primary" disabled={busy}>
              Gửi thông báo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false)
                setResult('')
              }}
            >
              Hủy
            </button>
          </div>
        </form>
      ) : (
        <div>
          <button
            className="primary"
            onClick={() => {
              clearError()
              setResult('')
              setOpen(true)
            }}
          >
            Tạo thông báo
          </button>
        </div>
      )}
    </>
  )
}

export function Notifications() {
  const { refresh, admin, classroom } = useApp()
  const scope = classroom ? '&classId=' + classroom.id : ''
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('all')
  const query = useClassQuery<Inbox>('notifications?page=' + page + '&filter=' + filter + scope)
  const { run, busy, error } = useAction()
  const data = query.value
  function read(id?: number) {
    run(async () => {
      await api('notifications/' + (id ? id + '/read' : 'read-all' + scope.replace('&', '?')), {})
      if (filter === 'unread' && (!id || data?.items.length === 1))
        setPage(id ? Math.max(1, page - 1) : 1)
      query.retry()
      await refresh()
    })
  }
  return (
    <>
      <Heading
        title="Thông báo"
        hint={data ? data.unread + ' chưa đọc · Giờ Việt Nam (UTC+7)' : 'Lịch sử thông báo'}
      >
        <button disabled={busy || !data?.unread} onClick={() => read()}>
          Đánh dấu tất cả đã đọc
        </button>
      </Heading>
      {admin && classroom?.status === 'ACTIVE' && (
        <Composer
          key={classroom.id}
          id={classroom.id}
          sent={() => {
            setPage(1)
            setFilter('all')
            query.retry()
            void refresh()
          }}
        />
      )}
      <div className="stack">
        <label>
          Loại thông báo
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(1)
            }}
          >
            {Object.entries(filters).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {error}
        {!data ? (
          <ClassLoad {...query} />
        ) : (
          <>
            {!data.items.length && <p>Không có thông báo trong mục này.</p>}
            {data.items.map((n) => (
              <section key={n.id} className={n.read ? 'panel stack' : 'panel stack unreadNotice'}>
                <div className="row between">
                  <small>
                    {admin && n.announcement ? 'Đã gửi' : filters[n.category]} · {date(n.created)}
                  </small>
                  {n.read ? <span>Đã đọc</span> : <strong>Chưa đọc</strong>}
                </div>
                <h2>{n.title}</h2>
                <NoticeBody notice={n} />
                {!admin && isInvitation(n) && (
                  <>
                    <p>Lời mời này có thể đã được xử lý hoặc thu hồi.</p>
                    <Link to="/classes/invitations">Xem lời mời còn hiệu lực</Link>
                  </>
                )}
                {!n.read && (
                  <button disabled={busy} onClick={() => read(n.id)}>
                    Đánh dấu đã đọc
                  </button>
                )}
              </section>
            ))}
            {(page > 1 || data.total > 20) && (
              <div className="row">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Trang trước
                </button>
                {page} / {Math.ceil(data.total / 20)}
                <button disabled={page * 20 >= data.total} onClick={() => setPage(page + 1)}>
                  Trang sau
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
