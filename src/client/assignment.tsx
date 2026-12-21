import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Plus, GripVertical, Trash2, ArrowUp } from 'lucide-react'
import { lang, initialAssignment, phase, scoreText, type Assignment } from '../shared/model'
import { api, Heading, Badge, Missing, useAction, useApp, Button } from './ui'
import { useDirty, reorder } from './forms'
import { AssignmentDetail } from './pages'
export function AssignmentForm() {
  const state = useApp()
  const { assignments, problems, refresh, user } = state,
    { id, classId } = useParams(),
    nav = useNavigate()
  const classes = ('classes' in state && Array.isArray(state.classes) ? state.classes : []).filter(
    (c) => c.status === 'ACTIVE',
  )
  const original = assignments.find((a) => a.id === Number(id)) || {
    ...initialAssignment,
    classId: Number(classId) || 0,
  }
  const [target, setTarget] = useState(original.classId)
  const [a, set] = useState(original),
    [query, search] = useState(''),
    [page, setPage] = useState(1),
    [preview, setPreview] = useState(false),
    drag = useRef(0)
  const { busy, run, error } = useAction()
  useDirty(JSON.stringify(a) !== JSON.stringify(original))
  if (id && (!original.id || (classId && original.classId !== Number(classId)))) return <Missing />
  if (preview) return <AssignmentDetail a={a} onBack={() => setPreview(false)} />
  const locked = a.status !== 'DRAFT'
  const choices = problems.filter(
    (p) =>
      p.ownerId === user.id &&
      ['PUBLIC', 'PRIVATE'].includes(p.status) &&
      !a.items.some((i) => i.pid === p.id) &&
      p.title.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const pageSize = 10
  const pages = Math.max(1, Math.ceil(choices.length / pageSize))
  const current = Math.min(page, pages)
  function edit(patch: Partial<Assignment>) {
    set({ ...a, ...patch })
  }
  function save(status: Assignment['status'], duplicate = false) {
    if (!duplicate && status !== 'DRAFT' && !confirm('Xác nhận áp dụng cho toàn lớp?')) return
    run(async () => {
      const { id } = await api<{ id: number }>('assignments', {
        ...a,
        classId: duplicate ? target : a.classId,
        status,
        ...(duplicate ? { id: 0, title: a.title + ' (bản sao)' } : {}),
      })
      await refresh()
      nav('/teacher/assignments/' + id)
    })
  }
  const total = a.items.reduce((s, x) => s + x.max, 0)
  const bool = {
    last: 'Lấy lần cuối thay vì điểm cao nhất',
    delay: 'Chỉ công bố sau khi đóng',
    review: 'Cho xem lại sau hạn',
    rank: 'Bật bảng xếp hạng',
    anonymous: 'Ẩn danh',
    live: 'Xếp hạng khi đang mở',
  }
  return (
    <>
      <Heading
        title={locked ? 'Thời hạn bài thực hành' : 'Soạn bài thực hành'}
        hint="Áp dụng cho toàn lớp · Giờ Việt Nam (UTC+7)"
      >
        <Badge value={phase(a)} />
        {!locked && (
          <button disabled={busy} onClick={() => setPreview(true)}>
            Xem trước
          </button>
        )}
        {id && (
          <button disabled={!target || busy} onClick={() => save('DRAFT', true)}>
            Nhân bản
          </button>
        )}
      </Heading>
      <label>
        {id ? 'Lớp nhận bản sao' : 'Lớp học'}
        <select
          value={id ? target : a.classId}
          disabled={!id && !!classId}
          onChange={(e) =>
            id ? setTarget(Number(e.target.value)) : edit({ classId: Number(e.target.value) })
          }
        >
          <option value={0}>Chọn lớp</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} · {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="stack">
        <section className="panel stack">
          <label>
            Tên bài thực hành
            <input disabled={locked} value={a.title} onChange={(e) => edit({ title: e.target.value })} />
          </label>
          <div className="pair">
            {(['open', 'due', 'end'] as const).map((k, i) =>
              i === 2 && !a.end ? null : (
                <label key={k}>
                  {['Mở lúc', 'Hạn nộp', 'Hạn muộn'][i]}
                  <input
                    type="datetime-local"
                    disabled={locked && !i}
                    value={a[k] ? new Date(a[k] + 25200000).toISOString().slice(0, 16) : ''}
                    onChange={(e) => edit({ [k]: Date.parse(e.target.value + '+07:00') || 0 })}
                  />
                </label>
              ),
            )}
            <label>
              Giới hạn lượt mỗi đề (0 = không giới hạn)
              <input
                type="number"
                min={0}
                disabled={locked}
                value={a.limit}
                onChange={(e) => edit({ limit: +e.target.value })}
              />
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              disabled={locked}
              checked={!!a.end}
              onChange={(e) =>
                edit({
                  end: e.target.checked ? (a.due || Date.now()) + 86400000 : 0,
                })
              }
            />
            Cho nộp muộn
          </label>
          {!!a.end && (
            <label>
              Mức phạt (%)
              <input
                type="number"
                min={0}
                max={100}
                disabled={locked}
                value={a.penalty}
                onChange={(e) => edit({ penalty: +e.target.value })}
              />
            </label>
          )}
        </section>
        <fieldset disabled={locked} className="panel stack">
          <div className="row between">
            <h2>Danh sách đề · {scoreText(total)} điểm</h2>
            <button
              disabled={!a.items.length}
              onClick={() =>
                edit({
                  items: a.items.map((i) => ({
                    ...i,
                    max: 10 / a.items.length,
                  })),
                })
              }
            >
              Chia đều 10 điểm
            </button>
          </div>
          {a.items.map((i, k) => {
            const p = problems.find((p) => p.id === i.pid)
            return (
              <div
                className="row"
                key={i.pid}
                draggable={!locked}
                onDragStart={() => (drag.current = k)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!locked) edit({ items: reorder(a.items, drag.current, k) })
                }}
              >
                <GripVertical />
                <b className="grow">{p?.title}</b>
                {p?.status === 'PUBLIC' && <Badge value="Đã công khai" />}
                <label>
                  Ngôn ngữ
                  <select
                    aria-label={'Ngôn ngữ cho ' + p?.title}
                    disabled={p?.languages.length === 1}
                    value={i.language || (p?.languages.length === 1 ? p.languages[0] : '')}
                    onChange={(e) =>
                      edit({
                        items: a.items.map((x) =>
                          x === i
                            ? {
                                ...x,
                                language: p?.languages.find((l) => l === e.target.value),
                              }
                            : x,
                        ),
                      })
                    }
                  >
                    {p?.languages.length !== 1 && <option value="">Sinh viên tự chọn</option>}
                    {p?.languages.map((l) => (
                      <option key={l} value={l}>
                        {lang(l)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Điểm tối đa
                  <input
                    type="number"
                    step="any"
                    value={i.max}
                    onChange={(e) =>
                      edit({
                        items: a.items.map((x) => (x === i ? { ...x, max: +e.target.value } : x)),
                      })
                    }
                  />
                </label>
                <button
                  disabled={!k}
                  title="Đưa lên"
                  onClick={() => edit({ items: reorder(a.items, k, k - 1) })}
                >
                  <ArrowUp />
                </button>
                <button title="Xóa" onClick={() => edit({ items: a.items.filter((x) => x !== i) })}>
                  <Trash2 />
                </button>
              </div>
            )
          })}
          {!locked && (
            <>
              <input
                placeholder="Tìm đề đã xuất bản"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  setPage(1)
                }}
              />
              {pages > 1 && (
                <div className="problemPages row">
                  <button disabled={current === 1} onClick={() => setPage(current - 1)}>
                    Trang trước
                  </button>
                  <span aria-live="polite">
                    {current} / {pages}
                  </span>
                  <button disabled={current === pages} onClick={() => setPage(current + 1)}>
                    Trang sau
                  </button>
                </div>
              )}
              <div className="problemChoices stack">
                {choices.slice((current - 1) * pageSize, current * pageSize).map((p) => (
                  <button key={p.id} onClick={() => edit({ items: [...a.items, { pid: p.id, max: 10 }] })}>
                    <Plus />
                    {p.title}
                  </button>
                ))}
                {!choices.length && <span>Không còn đề phù hợp.</span>}
              </div>
            </>
          )}
        </fieldset>
        <fieldset className="panel stack" disabled={locked}>
          <h2>Tính điểm và công bố</h2>
          {(Object.keys(bool) as (keyof typeof bool)[]).map((k) =>
            !a.rank && ['anonymous', 'live'].includes(k) ? null : (
              <label key={k}>
                <input type="checkbox" checked={a[k]} onChange={(e) => edit({ [k]: e.target.checked })} />
                {bool[k]}
              </label>
            ),
          )}
        </fieldset>
      </div>
      <fieldset disabled={busy} className="row footer">
        {error}
        {!locked && <button onClick={() => save('DRAFT')}>Lưu nháp</button>}
        {phase(a) === 'Đã đóng' && <button onClick={() => save('ARCHIVED')}>Lưu trữ</button>}
        {a.status !== 'ARCHIVED' && (
          <Button onClick={() => save('ASSIGNED')}>{locked ? 'Gia hạn' : 'Giao bài'}</Button>
        )}
      </fieldset>
    </>
  )
}
