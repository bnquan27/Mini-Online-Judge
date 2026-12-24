import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  api,
  Button,
  ClassLoad,
  ClassPager,
  Empty,
  Heading,
  useAction,
  useApp,
  useClassQuery,
  date,
  type ClassSummary,
  type ResultPage,
} from './ui'
type Relation = {
  classroom: ClassSummary
  status: string
  reason: string | null
  requestedAt: number | null
  invitedAt: number | null
}
const titles = { discover: 'Tìm lớp', invitations: 'Lời mời', requests: 'Yêu cầu đã gửi' }
const labels: Record<string, string> = {
  REQUESTED: 'Chờ duyệt',
  INVITED: 'Đã mời',
  ACTIVE: 'Đã tham gia',
  CANCELLED: 'Đã hủy',
  DECLINED: 'Đã từ chối lời mời',
  REJECTED: 'Bị từ chối',
  REMOVED: 'Cần lời mời mới',
  LEFT: 'Đã rời lớp',
}
export function DiscoverClasses({ view }: { view: keyof typeof titles }) {
  const navigate = useNavigate()
  const { refresh } = useApp(),
    action = useAction()
  const [page, setPage] = useState(1),
    [query, search] = useState('')
  const discover = view === 'discover',
    invites = view === 'invitations'
  const result = useClassQuery<ResultPage<ClassSummary>>(
    discover
      ? 'classes/search?' + new URLSearchParams({ page: String(page), pageSize: '20', query })
      : '',
  )
  const records = useClassQuery<Relation[]>(
    discover ? '' : invites ? 'invitations' : 'join-requests',
  )
  const items: Relation[] | undefined = discover
    ? result.value?.items.map((c) => ({
        classroom: c,
        status: c.membershipStatus ?? '',
        reason: null,
        invitedAt: null,
        requestedAt: null,
      }))
    : records.value
  const source = discover ? result : records
  function send(path: string, classId?: number) {
    void action.run(async () => {
      try {
        await api(path, {})
      } finally {
        source.retry()
        await refresh()
      }
      if (classId) navigate('/classes/' + classId)
    })
  }
  return (
    <>
      <Heading title={titles[view]} />
      <div className="stack">
        {discover && (
          <form autoComplete="off"
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              setPage(1)
              search(String(new FormData(e.currentTarget).get('query')).trim())
            }}
          >
            <input autoComplete="off"
              type="search"
              name="query"
              className="class-filter"
              aria-label="Tìm lớp"
              placeholder="Tên lớp, mã hoặc giảng viên"
            />
            <Button>Tìm kiếm</Button>
          </form>
        )}
        {action.error}
        {!items ? (
          <ClassLoad {...source} />
        ) : items.length === 0 ? (
          <Empty>
            {discover
              ? 'Không tìm thấy lớp phù hợp.'
              : invites
                ? 'Không có lời mời còn hiệu lực. Lời mời trước đó có thể đã được xử lý hoặc thu hồi.'
                : 'Bạn chưa gửi yêu cầu nào.'}
          </Empty>
        ) : (
          items.map(({ classroom: c, status, reason, invitedAt, requestedAt }) => {
            const time = invites ? invitedAt : requestedAt
            return (
              <section className="panel stack" key={c.id}>
                <div className="row between">
                  <h2>{c.name}</h2>
                  <strong>{labels[status]}</strong>
                </div>
                <p>
                  {c.code} · {c.instructorName}
                  {c.semester && ' · ' + c.semester}
                  {time && ' · ' + date(time)}
                </p>
                {c.description && <p>{c.description}</p>}
                {reason && <p>Lý do: {reason}</p>}
                <div className="row">
                  {status === 'ACTIVE' ? (
                    <Link to={'/classes/' + c.id}>Vào lớp</Link>
                  ) : (
                    c.status === 'ACTIVE' &&
                    (status === 'INVITED' ? (
                      invites ? (
                        <>
                          <Button
                            disabled={action.busy}
                            onClick={() => send('invitations/' + c.id + '/accept', c.id)}
                          >
                            Chấp nhận
                          </Button>
                          <Button
                            variant="outline"
                            disabled={action.busy}
                            onClick={() => send('invitations/' + c.id + '/decline')}
                          >
                            Từ chối
                          </Button>
                        </>
                      ) : (
                        <Link to="/classes/invitations">Xem lời mời</Link>
                      )
                    ) : status === 'REQUESTED' ? (
                      <Button
                        disabled={action.busy}
                        variant="outline"
                        onClick={() => send('classes/' + c.id + '/cancel')}
                      >
                        Hủy yêu cầu
                      </Button>
                    ) : (
                      status !== 'REMOVED' &&
                      c.visibility !== 'INVITE_ONLY' && (
                        <Button
                          disabled={action.busy}
                          onClick={() => send('classes/' + c.id + '/join')}
                        >
                          {status ? 'Xin lại' : 'Xin vào lớp'}
                        </Button>
                      )
                    ))
                  )}
                </div>
              </section>
            )
          })
        )}
        {result.value && <ClassPager {...result.value} onPage={setPage} />}
      </div>
    </>
  )
}
