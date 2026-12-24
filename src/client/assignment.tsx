import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Plus, GripVertical, Trash2, ArrowUp } from 'lucide-react'
import { lang, initialAssignment, phase, published, scoreText, type Assignment } from '../shared/model'
import { api, Heading, Badge, Missing, useAction, useApp, Button, Modal, serverTime, date } from './ui'
import { reorder } from './forms'
import { useDirty } from './dirty'
import { confirmAction, notify } from './dialogs'
import { AssignmentDetail } from './pages'
function localTime(t: number) {
  return t ? new Date(t + 25200000).toISOString().slice(0, 16) : ''
}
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
  const [dialog, show] = useState<'copy' | 'close'>()
  const [reason, setReason] = useState('')
  const [publishNow, publish] = useState(false)
  const [late, setLate] = useState(!!original.end)
  const [editingTimes, setEditingTimes] = useState<Record<string, string>>({})
  const [incomplete, setIncomplete] = useState<Record<string, boolean>>({})
  const searchProblems = useRef<HTMLInputElement>(null)
  const unfinished = Object.values(incomplete).some(Boolean)
  const [a, set] = useState(original),
    [query, search] = useState(''),
    [page, setPage] = useState(1),
    [preview, setPreview] = useState(false),
    drag = useRef(0)
  const { busy, run, error, clearError } = useAction()
  const allowNavigation = useDirty(unfinished || JSON.stringify(a) !== JSON.stringify(original))
  if (id && (!original.id || (classId && original.classId !== Number(classId)))) return <Missing />
  if (preview) return <AssignmentDetail a={a} onBack={() => setPreview(false)} />
  const locked = a.status !== 'DRAFT'
  const now = serverTime(state)
  const currentPhase = phase(original, now)
  const closed = currentPhase === 'Đã đóng'
  const frozen = original.status === 'ARCHIVED' || (locked && original.delay && published(original, now))
  const keepDue = currentPhase === 'Nộp muộn' && a.due === original.due
  const warning = {
    open: !locked && !!a.open && a.open <= now ? 'Giờ mở phải trong tương lai.' : '',
    due:
      !keepDue && !!a.due && a.due <= now
        ? 'Hạn nộp phải trong tương lai.'
        : a.due && a.due <= a.open
          ? 'Hạn nộp phải sau giờ mở.'
          : '',
    end:
      late && a.end <= now
        ? 'Hạn muộn phải trong tương lai.'
        : late && a.end <= a.due
          ? 'Hạn muộn phải sau hạn nộp.'
          : '',
  }
  const canClose = ['Đang mở', 'Nộp muộn'].includes(currentPhase)
  const classroom = state.classroom
  const list = '/teacher/classes/' + original.classId + '/assignments'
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
    clearError()
    set({ ...a, ...patch })
  }
  function removeDraft() {
    if (!id || locked || original.status !== 'DRAFT') return
    run(async () => {
      if (!(await confirmAction('Xóa bản nháp “' + original.title + '”? Không thể hoàn tác.', 'Xóa nháp')))
        return
      await api('assignments/' + original.id, undefined, 'DELETE')
      await refresh()
      allowNavigation()
      nav('/teacher/classes/' + original.classId + '/assignments', {
        replace: true,
      })
      notify('Đã xóa bản nháp bài thực hành.')
    })
  }
  async function finish(classId: number, id: number, message: string) {
    await refresh()
    allowNavigation()
    nav('/teacher/classes/' + classId + '/assignments/' + id, { replace: true })
    notify(message)
  }
  function closeNow() {
    run(async () => {
      await api('assignments/' + original.id + '/close', {
        publishNow: original.delay && publishNow,
        reason: reason.trim() || undefined,
      })
      await finish(original.classId, original.id, 'Đã đóng bài thực hành.')
    })
  }
  function save(status: Assignment['status'], duplicate = false) {
    run(async () => {
      const reopen = closed && status === 'ASSIGNED'
      function check() {
        if (status === 'ARCHIVED' || duplicate) return
        if (unfinished) throw Error('Hãy nhập đủ ngày và giờ hoặc xóa phần đang nhập dở.')
        const time = serverTime(state)
        if (!locked && a.open && a.open <= time) throw Error('Mở lúc phải trong tương lai.')
        if (locked && !reopen && (a.due < original.due || a.end < original.end))
          throw Error('Chỉ được gia hạn, không được rút ngắn thời gian nộp.')
        if ((!keepDue && a.due && a.due <= time) || (!a.due && status === 'ASSIGNED'))
          throw Error('Hãy chọn hạn nộp trong tương lai.')
        if (a.open && a.due && a.due <= a.open) throw Error('Hạn nộp phải sau giờ mở.')
        if (late && a.end <= time) throw Error('Hạn muộn phải trong tương lai.')
        if (late && (!a.due || a.end <= a.due)) throw Error('Hạn muộn phải sau hạn nộp.')
        if (status === 'ASSIGNED' && !a.open) throw Error('Hãy chọn giờ mở bài.')
        if (locked && original.delay && published(original, time))
          throw Error('Đã công bố kết quả, không thể thay đổi lịch.')
      }
      check()
      if (!a.title.trim()) throw Error('Hãy nhập tên bài thực hành.')
      if (!locked && status === 'ASSIGNED' && !a.items.length) {
        searchProblems.current?.focus()
        throw Error('Hãy chọn ít nhất một đề trước khi giao bài.')
      }
      if (!duplicate && status !== 'DRAFT') {
        const action = status === 'ARCHIVED' ? 'Lưu trữ' : reopen ? 'Mở lại' : locked ? 'Gia hạn' : 'Giao bài'
        const group = classes.find((c) => c.id === a.classId) ?? state.classroom
        const showTime = (time: number) => localTime(time).replace('T', ' ')
        const schedule = (item: Assignment) =>
          'Hạn nộp ' + showTime(item.due) + (item.end ? ' · Hạn muộn ' + showTime(item.end) : '')
        const details = [action + ' “' + a.title + '” cho lớp ' + (group?.name ?? '#' + a.classId) + '?']
        if (status === 'ASSIGNED') {
          details.push('Giờ Việt Nam (UTC+7) · Mở lúc ' + showTime(a.open))
          if (locked) details.push('Lịch cũ · ' + schedule(original))
          details.push('Lịch mới · ' + schedule(a))
          if (locked && a.due === original.due)
            details.push(keepDue ? 'Giữ hạn chính đã qua. Chỉ thay đổi hạn nộp muộn.' : 'Giữ nguyên hạn nộp vì hạn này vẫn hợp lệ.')
        }
        if (!(await confirmAction(details.join('\n'), action))) return
      }
      check()
      const destination = duplicate ? target : a.classId
      const { closedAt, publishAt, closeReason, ...fields } = a
      const { id } = reopen
        ? await api<{ id: number }>('assignments/' + original.id + '/reopen', { due: a.due, end: a.end })
        : await api<{ id: number }>('assignments', {
            ...(status === 'ARCHIVED' ? original : fields),
            classId: destination,
            status,
            ...(duplicate
              ? { id: 0, title: a.title.slice(0, 170) + ' (bản sao)', open: 0, due: 0, end: 0 }
              : {}),
          })
      await finish(destination, id, duplicate ? 'Đã nhân bản bài thực hành.' : 'Đã lưu bài thực hành.')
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
        <Badge value={currentPhase} />
        {!locked && (
          <button disabled={busy || unfinished} onClick={() => setPreview(true)}>
            Xem trước
          </button>
        )}
        {id && !locked && original.status === 'DRAFT' && (
          <button disabled={busy} onClick={removeDraft}>
            Xóa nháp
          </button>
        )}
        {id && (
          <button disabled={busy} onClick={() => show('copy')}>
            Nhân bản
          </button>
        )}
      </Heading>
      {dialog && (
        <Modal
          title={dialog === 'copy' ? 'Nhân bản bài thực hành' : 'Đóng ngay bài thực hành'}
          close={() => {
            if (!busy) {
              show(undefined)
              clearError()
            }
          }}
        >
          <p>{a.title}</p>
          {dialog === 'copy' ? (
            <>
              <p>Bản nháp mới không giữ lịch mở và hạn nộp cũ.</p>
              <label>
                Lớp nhận bản sao
                <select value={target} onChange={(e) => setTarget(+e.target.value)}>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <p>Ngừng nhận bài mới. Các lượt đã nhận vẫn được chấm. Giữ nguyên lịch gốc.</p>
              {original.delay && (
                <label>
                  <input type="checkbox" checked={publishNow} onChange={(e) => publish(e.target.checked)} />
                  Công bố ngay thay vì chờ đến {date(original.end || original.due)}
                </label>
              )}
              <label>
                Lý do (không bắt buộc)
                <input autoComplete="off" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            </>
          )}
          {error}
          <Button
            disabled={busy || (dialog === 'copy' && !classes.some((c) => c.id === target))}
            onClick={() => (dialog === 'copy' ? save('DRAFT', true) : closeNow())}
          >
            {dialog === 'copy' ? 'Nhân bản' : 'Đóng ngay'}
          </Button>
        </Modal>
      )}
      {!dialog && error && <div ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>{error}</div>}
      {classroom ? (
        <p>
          Lớp học · {classroom.code} · {classroom.name}
        </p>
      ) : (
        <label>
          Lớp học
          <select value={a.classId} onChange={(e) => edit({ classId: +e.target.value })}>
            <option value={0}>Chọn lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {locked && (
        <p className="notice">
          {original.status === 'ARCHIVED'
            ? 'Bài đã lưu trữ.'
            : frozen
              ? 'Đã công bố kết quả trì hoãn. Không thể mở lại.'
              : closed
                ? original.due > now
                  ? 'Bạn có thể giữ nguyên hạn nộp còn hiệu lực hoặc chọn hạn khác để mở lại bài.'
                  : 'Chọn hạn nộp trong tương lai để mở lại bài. Nếu có hạn muộn, hãy đặt sau hạn nộp.'
                : 'Chỉ có thể gia hạn bài đã giao.'}
        </p>
      )}
      <div className="stack">
        <section className="panel stack">
          <label>
            Tên bài thực hành
            <input autoComplete="off" disabled={locked} value={a.title} onChange={(e) => edit({ title: e.target.value })} />
          </label>
          {!locked && <small>Giờ mở và hạn nộp bắt buộc khi giao bài. Có thể để trống khi lưu nháp.</small>}
          <div className="pair">
            {(['open', 'due', 'end'] as const).map((k, i) =>
              i === 2 && !late ? null : (
                <label key={k}>
                  {['Mở lúc', 'Hạn nộp', 'Hạn muộn'][i]}
                  <input autoComplete="off"
                    type="datetime-local"
                    aria-label={['Mở lúc', 'Hạn nộp', 'Hạn muộn'][i]}
                    aria-invalid={!frozen && !!warning[k]}
                    aria-describedby={!frozen && warning[k] ? 'warning-' + k : undefined}
                    disabled={frozen || (locked && !i)}
                    onFocus={e => setEditingTimes({ ...editingTimes, [k]: e.currentTarget.min })}
                    onBlur={e => {
                      const partial = e.currentTarget.validity.badInput
                      setIncomplete({ ...incomplete, [k]: partial })
                      if (!partial) setEditingTimes({ ...editingTimes, [k]: '' })
                    }}
                    onKeyUp={e => setIncomplete({ ...incomplete, [k]: e.currentTarget.validity.badInput })}
                    min={editingTimes[k] || (
                      keepDue && k === 'due'
                        ? localTime(original.due)
                        : localTime(
                            (Math.floor(
                              Math.max(
                                now,
                                i === 1 ? a.open : i === 2 ? a.due : 0,
                                locked && !closed ? original[k] - 1 : 0,
                              ) / 60000,
                            ) +
                              1) *
                              60000,
                          )
                    )}
                    defaultValue={localTime(a[k])}
                    onInput={e => {
                      const field = e.currentTarget
                      setIncomplete({ ...incomplete, [k]: field.validity.badInput })
                      if (!field.validity.badInput) edit({ [k]: field.value ? Date.parse(field.value + '+07:00') : 0 })
                    }}
                  />
                  {!frozen && warning[k] && <small id={'warning-' + k}>{warning[k]}</small>}
                </label>
              ),
            )}
            <label>
              Giới hạn lượt mỗi đề (0 = không giới hạn)
              <input autoComplete="off"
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
              checked={late}
              onChange={(e) => {
                setLate(e.target.checked)
                setIncomplete({ ...incomplete, end: false })
                setEditingTimes({ ...editingTimes, end: '' })
                edit({ end: e.target.checked ? Math.max(a.due, now) + 86400000 : 0 })
              }}
            />
            Cho nộp muộn
          </label>
          {!!a.end && (
            <label>
              Mức phạt (%)
              <input autoComplete="off"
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
                  <input autoComplete="off"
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
              <input autoComplete="off"
                ref={searchProblems}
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
      <fieldset disabled={busy} className="row footer assignmentActions">
        {!locked && <button onClick={() => save('DRAFT')}>Lưu nháp</button>}
        <button onClick={() => nav(list + (id ? '/' + original.id : ''))}>Hủy</button>
        {canClose && (
          <button
            onClick={() => {
              publish(false)
              show('close')
            }}
          >
            Đóng ngay
          </button>
        )}
        {closed && <button onClick={() => save('ARCHIVED')}>Lưu trữ</button>}
        {!frozen && (
          <Button onClick={() => save('ASSIGNED')}>
            {closed ? 'Mở lại' : locked ? 'Gia hạn' : 'Giao bài'}
          </Button>
        )}
      </fieldset>
    </>
  )
}
