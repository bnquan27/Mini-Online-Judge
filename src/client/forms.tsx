import { languages } from '../shared/languages'
import { useState, useEffect, useRef } from 'react'
import { unstable_usePrompt, useNavigate, useParams, Link, Navigate } from 'react-router-dom'
import { Plus, Copy, Trash2, GripVertical, ArrowUp } from 'lucide-react'
import { initialProblem, scoreText, lang, labels, type Problem } from '../shared/model'
import { api, Heading, Badge, useApp, useAction, Missing, Button } from './ui'
import { Statement } from './markdown'
export function useDirty(dirty: boolean) {
  unstable_usePrompt({
    when: ({ historyAction, currentLocation, nextLocation }) =>
      dirty && historyAction === 'POP' && currentLocation.pathname !== nextLocation.pathname,
    message: 'Bỏ thay đổi chưa lưu?',
  })
  useEffect(() => {
    if (!dirty) return
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest('a')
      if (a && !a.hash && !confirm('Bỏ thay đổi chưa lưu?')) {
        e.stopPropagation()
        e.preventDefault()
      }
    }
    window.addEventListener('beforeunload', leave)
    document.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('beforeunload', leave)
      document.removeEventListener('click', click, true)
    }
  }, [dirty])
}
export function Students() {
  return <Navigate to="/teacher/classes" replace />
}
export function reorder<T>(items: T[], from: number, to: number) {
  const list = [...items]
  list.splice(to, 0, ...list.splice(from, 1))
  return list
}
export function ProblemForm() {
  const { problems, refresh, user } = useApp(),
    { id } = useParams(),
    nav = useNavigate()
  const original = problems.find((p) => p.id === Number(id)) || initialProblem
  const [p, set] = useState(original),
    [template, selectTemplate] = useState(original.languages[0]),
    [auto, slugify] = useState(!id),
    drag = useRef(0)
  const { busy, run, error } = useAction()
  useDirty(p !== original && JSON.stringify(p) !== JSON.stringify(original))
  if (id && (!original.id || original.ownerId !== user.id)) return <Missing />
  function update(fields: Partial<Problem>) {
    set({ ...p, ...fields })
  }
  const sum = p.tests.reduce((s, t) => s + t.weight, 0)
  const language = p.languages.includes(template) ? template : p.languages[0]
  function save(status: Problem['status'], duplicate = false) {
    if (!duplicate && status !== p.status && !confirm('Xác nhận chuyển đề sang ' + labels[status] + '?'))
      return
    run(async () => {
      const { id } = await api<{ id: number }>('problems', {
        ...p,
        status,
        ...(duplicate
          ? {
              id: 0,
              slug: p.slug + '-' + Date.now(),
              title: p.title + ' (bản sao)',
            }
          : {}),
      })
      await refresh()
      set({ ...p, status, id })
      nav('/teacher/problems/' + id + '/edit', { replace: true })
    })
  }
  return (
    <>
      <Heading title={id ? 'Chỉnh sửa đề' : 'Tạo đề mới'}>
        <Badge value={p.status} />
        {id && (
          <>
            <button onClick={() => save('DRAFT', true)}>
              <Copy />
              Nhân bản
            </button>
            <Link to={'/problems/' + id}>Thử đề đã lưu</Link>
          </>
        )}
      </Heading>
      <div className="row stickyNav">
        {['Thông tin', 'Nội dung', 'Test case', 'Mã mẫu'].map((x, i) => (
          <a key={x} href={'#s' + i}>
            {x}
          </a>
        ))}
      </div>
      <div className="stack">
        <section id="s0" className="panel stack">
          <h2>Thông tin chung</h2>
          <div className="pair">
            <label>
              Tên đề
              <input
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
              <input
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
              <input value={p.tags} onChange={(e) => update({ tags: e.target.value })} />
            </label>
            <label>
              Thời gian (ms)
              <input type="number" value={p.time} onChange={(e) => update({ time: +e.target.value })} />
            </label>
            <label>
              Bộ nhớ (MB)
              <input type="number" value={p.memory} onChange={(e) => update({ memory: +e.target.value })} />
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
          <label>
            Nội dung Markdown
            <textarea rows={14} value={p.statement} onChange={(e) => update({ statement: e.target.value })} />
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
                onDrop={() => update({ tests: reorder(p.tests, drag.current, i) })}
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
                        <textarea
                          value={t[field]}
                          onChange={(e) => edit({ [field]: e.target.value, [empty]: undefined })}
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
                  <option value="1">Công khai</option>
                  <option value="0">Ẩn</option>
                </select>
                <label>
                  Trọng số
                  <input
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
            <label className="button">
              Nhập .in / .out
              <input
                type="file"
                hidden
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files || [])
                  run(async () => {
                    const tests = await Promise.all(
                      files
                        .filter((f) => f.name.endsWith('.in'))
                        .map(async (f) => {
                          const out = files.find((x) => x.name === f.name.slice(0, -3) + '.out')
                          if (!out) throw Error('Thiếu Output cho ' + f.name)
                          return {
                            input: await f.text(),
                            expected: await out.text(),
                            sample: false,
                            weight: 1,
                          }
                        }),
                    )
                    if (tests.length * 2 !== files.length) throw Error('Kiểm tra lại từng cặp .in và .out')
                    update({ tests: [...p.tests, ...tests] })
                  })
                }}
              />
            </label>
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
            <textarea rows={8} value={p[language]} onChange={(e) => update({ [language]: e.target.value })} />
          </label>
        </section>
      </div>
      <fieldset disabled={busy} className="row footer">
        {error}
        {id && p.status !== 'ARCHIVED' && <button onClick={() => save('ARCHIVED')}>Lưu trữ</button>}
        {(p.status === 'DRAFT' || p.status === 'PRIVATE') && (
          <button onClick={() => save('PUBLIC')}>Công khai</button>
        )}
        {(p.status === 'DRAFT' || p.status === 'PUBLIC') && (
          <button onClick={() => save('PRIVATE')}>Xuất bản riêng tư</button>
        )}
        {p.status === 'ARCHIVED' ? (
          <Button onClick={() => save('PRIVATE')}>Khôi phục</Button>
        ) : (
          <Button onClick={() => save(p.status)}>{p.status === 'DRAFT' ? 'Lưu nháp' : 'Lưu thay đổi'}</Button>
        )}
      </fieldset>
    </>
  )
}
