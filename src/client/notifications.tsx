import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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

export function UnreadCount() {
  const { user, now } = useApp()
  const [count, setCount] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/notifications?page=1&filter=unread', {signal: controller.signal})
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (!controller.signal.aborted) setCount(data?.unread ?? 0) })
      .catch(() => { if (!controller.signal.aborted) setCount(0) })
    return () => controller.abort()
  }, [user.id, now])
  return count ? <b>{count}</b> : null
}
export function Notifications() {
  const { refresh, admin } = useApp()
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('all')
  const query = useClassQuery<{ items: Notice[]; total: number; unread: number }>(
    'notifications?page=' + page + '&filter=' + filter,
  )
  const { run, busy, error } = useAction()
  const data = query.value
  function read(id?: number) {
    run(async () => {
      await api('notifications/' + (id ? id + '/read' : 'read-all'), {})
      if (filter === 'unread' && (!id || data?.items.length === 1)) setPage(id ? Math.max(1, page - 1) : 1)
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
              <section key={n.id} className="panel stack">
                <div className="row between">
                  <small>
                    {filters[n.category]} · {date(n.created)}
                  </small>
                  {n.read ? <span>Đã đọc</span> : <strong>Chưa đọc</strong>}
                </div>
                <h2>{n.title}</h2>
                <p className="whitespace-pre-wrap break-words">{n.body}</p>
                {!admin && n.category === 'class' && n.title === invitationTitle && (
                  <Link to="/classes/invitations">Xem lời mời còn hiệu lực</Link>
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
