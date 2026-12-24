import { publicationIssues } from '../shared/publication'
import { languages } from '../shared/languages'
import { useState, useRef } from 'react'
import { useLocation, useNavigate, useParams, Link, Navigate } from 'react-router-dom'
import { Plus, Copy, Trash2, GripVertical, ArrowUp } from 'lucide-react'
import { initialProblem, scoreText, lang, labels, type Problem } from '../shared/model'
import { api, catalogQuery, Heading, Badge, useApp, useAction, Missing, Button } from './ui'
import { Statement } from './markdown'
import { useDirty } from './dirty'
import { confirmAction, notify } from './dialogs'
import { ProblemNav, StatementImport } from './problem-tools'
import './catalog.css'
import { CaseTransfer } from './case-transfer'
export { useDirty }
export function Students() {
  return <Navigate to="/teacher/classes" replace />
}
export function reorder<T>(items: T[], from: number, to: number) {
  const list = [...items]
  list.splice(to, 0, ...list.splice(from, 1))
  return list
}
export function ProblemForm() {
  const { problems, refresh, user, classes } = useApp(),
    { id } = useParams(),
    nav = useNavigate()
  const { state } = useLocation()
  const original = problems.find((p) => p.id === Number(id)) || initialProblem
  const [p, set] = useState(original),
    [template, selectTemplate] = useState(original.languages[0]),
    [auto, slugify] = useState(!id),
    drag = useRef(0)
  const { busy, run, error, clearError } = useAction()
  const initialPublic = original.status === 'PUBLIC' || (original.status === 'DRAFT' && original.publishPublic === true)
  const [isPublic, publish] = useState(initialPublic)
  const leave = useDirty(
    isPublic !== initialPublic ||
      (p !== original && JSON.stringify(p) !== JSON.stringify(original)),
  )
  if (id && (!original.id || original.ownerId !== user.id)) return <Missing />
  function update(fields: Partial<Problem>) {
    clearError()
    set((current) => ({ ...current, ...fields }))
  }
  const available = (classes ?? []).filter(
    (c) => c.status === 'ACTIVE' && (c.ownerId == null || c.ownerId === user.id),
  )
  const classIds = available.filter((c) => p.classIds?.includes(c.id)).map((c) => c.id)
  const sum = p.tests.reduce((s, t) => s + t.weight, 0)
  const language = p.languages.includes(template) ? template : p.languages[0]
  async function finish(message: string, savedId?: number) {
    await refresh()
    leave()
    nav({ pathname: '/teacher/problems', search: catalogQuery(state?.catalogSearch) }, {
      replace: true,
      state: { savedId },
    })
    notify(message)
  }
  function remove() {
    run(async () => {
      if (
        !id ||
        original.status !== 'DRAFT' ||
        !(await confirmAction('Xóa vĩnh viễn đề nháp “' + p.title + '”?'))
      )
        return
      await api('problems/' + id, undefined, 'DELETE')
      await finish('Đã xóa đề nháp.')
    })
  }
  function save(status: Problem['status'], duplicate = false) {
    run(async () => {
      if (!p.title.trim()) throw Error('Hãy nhập tên đề.')
      if (!/^[a-z0-9-]{1,80}$/.test(p.slug)) throw Error('Mã đề cần từ 1 đến 80 ký tự gồm chữ thường không dấu, số hoặc dấu gạch ngang.')
      if (status === 'PUBLIC' || status === 'PRIVATE') {
        const issue = publicationIssues({ ...p, status, classIds })[0]
        if (issue) {
          const selector = issue.field === 'tests' ? issue.code === 'INVALID_WEIGHT' ? '#s2 input[type=number]' : '#add-test'
            : issue.field === 'statement' ? '#s1 textarea'
            : issue.field === 'classIds' ? '.problemClasses :is(input,a)' : '#s0 input'
          const fields = 'testIndex' in issue
            ? document.querySelectorAll('.test')[issue.testIndex]?.querySelectorAll('textarea')
            : null
          const target = fields?.[issue.code === 'MISSING_OUTPUT' ? 1 : 0] ?? document.querySelector<HTMLElement>(selector)
          target?.focus()
          target?.scrollIntoView({ block: 'center' })
          throw Error(issue.message)
        }
      }
      if (duplicate) {
        if (!(await confirmAction('Tạo bản sao nháp của đề “' + p.title + '”?'))) return
      } else if (
        status !== p.status &&
        !(await confirmAction((p.status === 'DRAFT' && status !== 'ARCHIVED' ? 'Xuất bản ' : 'Xác nhận chuyển đề sang ') + labels[status].toLowerCase() + '?'))
      )
        return
      const saved = await api<{ id: number }>('problems', {
        ...p,
        status,
        classIds: duplicate ? [] : classIds,
        publishPublic: status === 'DRAFT' ? !duplicate && isPublic : undefined,
        ...(duplicate
          ? {
              id: 0,
              slug: p.slug.slice(0, 66) + '-' + Date.now(),
              title: p.title.slice(0, 170) + ' (bản sao)',
            }
          : {}),
      })
      await finish(duplicate ? 'Đã tạo bản sao nháp.' : 'Đã lưu đề.', saved.id)
    })
  }
  return (
    <>
      <Heading title={id ? 'Chỉnh sửa đề' : 'Tạo đề mới'}>
        <Badge value={p.status} />
        {id && (
          <>
            {original.status === 'DRAFT' && (
              <button disabled={busy} onClick={remove}>
                <Trash2 /> Xóa nháp
              </button>
            )}
            <button disabled={busy} onClick={() => save('DRAFT', true)}>
              <Copy />
              Nhân bản
            </button>
            <Link to={'/problems/' + id}>Thử đề đã lưu</Link>
          </>
        )}
      </Heading>
      <ProblemNav />
      <div className="stack" onFocus={e=>{
        const input=e.target
        if(input.matches(':focus-visible')) {
          const rect=input.getBoundingClientRect()
          const top=document.querySelector('.footer')?.getBoundingClientRect().top ?? innerHeight
          if(rect.bottom>top || rect.top<120) input.scrollIntoView({block:'center'})
        }
      }}>
        <section id="s0" className="panel stack">
          <h2>Thông tin chung</h2>
          {p.status !== 'ARCHIVED' && (
            <div className="row">
              <button
                role="switch"
                aria-checked={isPublic}
                className="problemVisibility"
                onClick={() => publish(!isPublic)}
              >
                Công khai
              </button>
              <small>{isPublic ? 'Công khai khi xuất bản' : 'Riêng tư khi xuất bản'}</small>
            </div>
          )}
          {p.status !== 'ARCHIVED' && (
            <fieldset className="problemClasses">
              <legend>Lớp luyện tập</legend>
              <small className="muted">
                {isPublic
                  ? 'Chỉ thành viên đang hoạt động của các lớp đã chọn được luyện tập sau khi xuất bản.'
                  : 'Đề riêng tư chỉ hiện với bạn trong ngân hàng. Quyền làm bài được giao tính riêng.'}
              </small>
              <div className="row">
                {available.map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      checked={classIds.includes(c.id)}
                      onChange={(e) =>
                        update({ classIds: e.target.checked ? [...classIds, c.id] : classIds.filter((id) => id !== c.id) })
                      }
                    />
                    {c.code} · {c.name}
                  </label>
                ))}
                {!available.length && <Link to="/teacher/classes">Chưa có lớp đang hoạt động. Quản lý lớp</Link>}
              </div>
            </fieldset>
          )}
          <div className="pair">
            <label>
              Tên đề
              <input autoComplete="off"
                value={p.title}
                onChange={(e) => {
                  const title = e.target.value
                  update({
                    title,
                    ...(auto
                      ? {
                          slug: title
                            .normalize('NFD')
                            .toLowerCase()
                            .replace(/đ/g, 'd')
                            .replace(/[\u0300-\u036f]/g, '')
                            .replace(/[^a-z0-9]+/g, '-')
                            .replace(/-$/, ''),
                        }
                      : {}),
                  })
                }}
              />
            </label>
            <label>
              Mã đề
              <input autoComplete="off"
                value={p.slug}
                onChange={(e) => {
                  slugify(false)
                  update({ slug: e.target.value })
                }}
              />
            </label>
            <label>
              Độ khó
              <select
                value={p.difficulty}
                onChange={(e) =>
                  update({
                    difficulty: e.target.value as Problem['difficulty'],
                  })
                }
              >
                {['Dễ', 'Trung bình', 'Khó'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Chủ đề
              <input autoComplete="off" value={p.tags} onChange={(e) => update({ tags: e.target.value })} />
            </label>
            <label>
              Thời gian (ms)
              <input autoComplete="off" type="number" value={p.time} onChange={(e) => update({ time: +e.target.value })} />
            </label>
            <label>
              Bộ nhớ (MB)
              <input autoComplete="off" type="number" value={p.memory} onChange={(e) => update({ memory: +e.target.value })} />
            </label>
          </div>
          <div className="pair">
            <label>
              Ngôn ngữ cho phép
              <select
                value={
                  p.languages.length === languages.length
                    ? 'all'
                    : p.languages.length === 1
                      ? p.languages[0]
                      : 'custom'
                }
                onChange={(e) =>
                  update({
                    languages:
                      e.target.value === 'all'
                        ? [...languages]
                        : languages.filter((l) => l === e.target.value),
                  })
                }
              >
                <option value="all">Tất cả ngôn ngữ</option>
                {p.languages.length > 1 && p.languages.length < languages.length && (
                  <option value="custom" disabled>
                    {p.languages.map(lang).join(' / ')}
                  </option>
                )}
                {languages.map((l) => (
                  <option key={l} value={l}>
                    Chỉ {lang(l)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={p.exact}
                onChange={(e) => update({ exact: e.target.checked })}
              />
              So khớp chính xác
            </label>
          </div>
        </section>
        <section id="s1" className="panel pair">
          <StatementImport problem={p} apply={(statement) => update({ statement })} />
          <label>
            Nội dung Markdown
            <textarea autoComplete="off" rows={14} value={p.statement} onChange={(e) => update({ statement: e.target.value })} />
          </label>
          <div>
            <h3>Xem trước</h3>
            <Statement p={p} />
          </div>
        </section>
        <section className="panel stack" id="s2">
          <h2>Test case · Tổng trọng số {sum}</h2>
          <p>
            Chương trình đọc Input từ stdin và ghi Output ra stdout. Nếu dữ liệu là chuỗi rỗng, hãy xác nhận
            bên dưới ô tương ứng.
          </p>
          <CaseTransfer tests={p.tests} slug={p.slug} disabled={busy} apply={(tests) => update({ tests })} />
          {p.tests.map((t, i) => {
            const edit = (patch: Partial<typeof t>) =>
              update({
                tests: p.tests.map((x, j) => (i === j ? { ...x, ...patch } : x)),
              })
            return (
              <div
                key={i}
                className="row test"
                role="group"
                aria-label={'Test ' + (i + 1)}
                draggable
                onDragStart={() => (drag.current = i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (!e.dataTransfer.files.length) update({ tests: reorder(p.tests, drag.current, i) })
                }}
              >
                <strong>
                  <GripVertical /> Test {i + 1}
                </strong>
                {(['input', 'expected'] as const).map((field) => {
                  const label = field === 'input' ? 'Input' : 'Output'
                  const empty = field === 'input' ? 'emptyInput' : 'emptyOutput'
                  return (
                    <div key={field} className="grow">
                      <label>
                        {label}
                        <textarea autoComplete="off"
                          value={t[field]}
                          onChange={(e) =>
                            edit({
                              [field]: e.target.value,
                              [empty]: undefined,
                            })
                          }
                        />
                      </label>
                      {!t[field] && (
                        <label>
                          <input
                            type="checkbox"
                            checked={!!t[empty]}
                            onChange={(e) => edit({ [empty]: e.target.checked || undefined })}
                          />
                          {label} rỗng
                        </label>
                      )}
                    </div>
                  )
                })}
                <select
                  aria-label="Loại test"
                  value={Number(t.sample)}
                  onChange={(e) => edit({ sample: !!+e.target.value })}
                >
                  <option value="1">Test mẫu</option>
                  <option value="0">Test ẩn</option>
                </select>
                <label>
                  Trọng số
                  <input autoComplete="off"
                    type="number"
                    min={0}
                    value={t.weight}
                    onChange={(e) => edit({ weight: +e.target.value })}
                  />
                </label>
                <span>{scoreText(sum ? (t.weight * 100) / sum : 0)}%</span>
                <button
                  aria-label="Đưa lên"
                  disabled={!i}
                  onClick={() => update({ tests: reorder(p.tests, i, i - 1) })}
                >
                  <ArrowUp />
                </button>
                <button
                  aria-label="Xóa test"
                  onClick={() => update({ tests: p.tests.filter((x) => x !== t) })}
                >
                  <Trash2 />
                </button>
              </div>
            )
          })}
          <div className="row">
            <button
              id="add-test"
              disabled={busy || p.tests.length >= 100}
              onClick={() =>
                update({
                  tests: [
                    ...p.tests,
                    {
                      input: '',
                      expected: '',
                      sample: !p.tests.length,
                      weight: 1,
                    },
                  ],
                })
              }
            >
              <Plus />
              Thêm test
            </button>
            <button onClick={() => update({ tests: p.tests.map((t) => ({ ...t, weight: 1 })) })}>
              Đặt tất cả về 1
            </button>
          </div>
        </section>
        <section className="panel stack" id="s3">
          {p.languages.length > 1 && (
            <label>
              Ngôn ngữ mã mẫu
              <select value={language} onChange={(e) => selectTemplate(p.languages[e.target.selectedIndex])}>
                {p.languages.map((l) => (
                  <option key={l} value={l}>
                    {lang(l)}
                    {p[l].trim() && ' · đã nhập'}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Mã mẫu {lang(language)} (để trống để sinh viên tự viết)
            <textarea autoComplete="off" rows={8} value={p[language]} onChange={(e) => update({ [language]: e.target.value })} />
          </label>
        </section>
      </div>
      <fieldset disabled={busy} className="row footer">
        {error}
        {id && p.status !== 'ARCHIVED' && <button onClick={() => save('ARCHIVED')}>Lưu trữ</button>}
        {p.status === 'DRAFT' && <button onClick={() => save('DRAFT')}>Lưu nháp</button>}
        {p.status === 'ARCHIVED' ? (
          <Button onClick={() => save('PRIVATE')}>Khôi phục</Button>
        ) : (
          <Button onClick={() => save(isPublic ? 'PUBLIC' : 'PRIVATE')}>
            {p.status === 'DRAFT' ? isPublic ? 'Xuất bản công khai' : 'Xuất bản riêng tư' : 'Lưu thay đổi'}
          </Button>
        )}
      </fieldset>
    </>
  )
}
