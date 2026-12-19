import { templates, twoSum, type Signature } from '../shared/solution'
import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { Plus, Copy, Trash2, GripVertical, ArrowUp } from 'lucide-react'
import { initialProblem, scoreText, lang, labels, type User, type Problem } from '../shared/model'
import { api, Heading, Grid, Badge, Modal, useApp, useAction, Missing, Button } from './ui'
import { Statement } from './markdown'
export function useDirty(dirty: boolean) {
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
const blank = { id: 0, code: '', name: '', email: '', status: '', role: 'student', temporary: false }
export function Students() {
  const { users, refresh } = useApp(),
    [edit, set] = useState<User>(),
    [temps, show] = useState<string[]>([]),
    [selected, pick] = useState<number[]>([]),
    [preview, upload] = useState<User[]>([])
  const { run, busy, error } = useAction()
  function save(action: string, list = edit ? [edit] : []) {
    if (action !== 'edit' && !confirm('Xác nhận thao tác cho ' + list.length + ' sinh viên?')) return
    run(async () => {
      const issued: string[] = []
      const conflicts: User[] = []
      try {
        for (const v of list) {
          try {
            const { temp } = await api<{ temp?: string }>('users', { ...v, action })
            if (temp) issued.push(v.code + ' · ' + temp)
          } catch (error) {
            if (
              !preview.length ||
              action !== 'create' ||
              !(error instanceof Error && 'status' in error && error.status === 409)
            )
              throw error
            conflicts.push(v)
          }
        }
        set(undefined)
        pick([])
        upload(conflicts)
      } finally {
        show(issued)
        await refresh()
      }
    })
  }
  function issue(v: User, i: number) {
    if (
      users.some((u) => u.code === v.code || u.email === v.email) ||
      preview.slice(0, i).some((u) => u.code === v.code || u.email === v.email)
    )
      return 'Trùng MSSV hoặc email'
    return /^[a-zA-Z0-9_-]{1,30}$/.test(v.code) && v.name.length >= 2 && /^\S+@\S+\.\w+$/.test(v.email)
      ? ''
      : 'Kiểm tra dữ liệu'
  }
  return (
    <>
      <Heading title="Sinh viên" hint="Quản lý tài khoản và yêu cầu tham gia lớp.">
        <button
          onClick={() =>
            run(async () => {
              const { Workbook } = await import('exceljs'),
                book = new Workbook()
              const sheet = book.addWorksheet('Sinh viên')
              sheet.addRow(['MSSV', 'Họ tên', 'Email'])
              sheet.getColumn(1).numFmt = '@'
              const link = document.createElement('a')
              link.download = 'sinh-vien.xlsx'
              link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]))
              link.click()
              setTimeout(() => URL.revokeObjectURL(link.href), 2000)
            })
          }
        >
          Tải mẫu
        </button>
        <label className="button">
          Nhập Excel
          <input
            hidden
            type="file"
            accept=".xlsx"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file)
                run(async () => {
                  const { Workbook } = await import('exceljs'),
                    book = new Workbook()
                  await book.xlsx.load(await file.arrayBuffer())
                  const rows: User[] = []
                  book.worksheets[0].eachRow((row, n) => {
                    if (n > 1)
                      rows.push({
                        ...blank,
                        code: row.getCell(1).text.trim(),
                        name: row.getCell(2).text.trim(),
                        email: row.getCell(3).text.trim().toLowerCase(),
                      })
                  })
                  if (!rows.length) throw Error('Tệp trống.')
                  upload(rows)
                })
              e.target.value = ''
            }}
          />
        </label>
        <Button onClick={() => set(blank)}>
          <Plus />
          Thêm sinh viên
        </Button>
      </Heading>
      {!edit && error}
      {!!selected.length && (
        <button
          disabled={busy}
          onClick={() =>
            save(
              'approve',
              users.filter((u) => selected.includes(u.id)),
            )
          }
        >
          Duyệt {selected.length} yêu cầu
        </button>
      )}
      <Grid
        items={users}
        columns={['', 'MSSV', 'Họ tên', 'Email', 'Trạng thái', '']}
        filters={{ 'Trạng thái': (u) => u.status }}
        search={(u) => u.code + u.name + u.email}
        render={(u) => [
          u.status === 'PENDING' && (
            <input
              aria-label={'Chọn ' + u.name}
              type="checkbox"
              checked={selected.includes(u.id)}
              onChange={(e) =>
                pick(e.target.checked ? [...selected, u.id] : selected.filter((x) => x !== u.id))
              }
            />
          ),
          u.code,
          u.name,
          u.email,
          <Badge value={u.status} />,
          <button onClick={() => set(u)}>Chi tiết</button>,
        ]}
      />
      {edit && (
        <Modal title={edit.id ? 'Thông tin sinh viên' : 'Thêm sinh viên'} close={() => set(undefined)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              save(edit.id ? 'edit' : 'create')
            }}
          >
            {(['code', 'name', 'email'] as const).map((k, i) => (
              <label key={k}>
                {['MSSV', 'Họ tên', 'Email'][i]}
                <input
                  required
                  type={i === 2 ? 'email' : 'text'}
                  value={edit[k]}
                  onChange={(e) => set({ ...edit, [k]: e.target.value })}
                />
              </label>
            ))}
            {edit.status === 'PENDING' && (
              <label>
                Lý do từ chối
                <input onChange={(e) => set({ ...edit, reason: e.target.value })} />
              </label>
            )}
            {error}
            <fieldset className="row" disabled={busy}>
              <Button>Lưu</Button>
              {Object.entries(
                edit.status === 'PENDING'
                  ? { approve: 'Duyệt', reject: 'Từ chối' }
                  : edit.status === 'ACTIVE'
                    ? { lock: 'Khóa', reset: 'Đặt lại mật khẩu' }
                    : edit.status === 'LOCKED'
                      ? { unlock: 'Mở khóa' }
                      : {},
              ).map(([k, v]) => (
                <button key={k} type="button" onClick={() => save(k)}>
                  {v}
                </button>
              ))}
            </fieldset>
          </form>
        </Modal>
      )}
      {preview.length > 0 && !temps.length && (
        <Modal title="Xem trước" close={() => upload([])}>
          {preview.map((u, i) => (
            <p key={i}>
              {i + 2}. {u.code} · {u.name} · {u.email} · {issue(u, i) || 'Hợp lệ'}
            </p>
          ))}
          {error}
          <Button
            disabled={busy || !preview.some((v, i) => !issue(v, i))}
            onClick={() =>
              save(
                'create',
                preview.filter((u, i) => !issue(u, i)),
              )
            }
          >
            Tạo các dòng hợp lệ
          </Button>
        </Modal>
      )}
      {!!temps.length && (
        <Modal title="Mật khẩu tạm · chỉ hiện một lần" close={() => show([])}>
          <pre>{temps.join('\n')}</pre>
        </Modal>
      )}
    </>
  )
}
const defaultSolution: Signature = {
  method: 'solve',
  params: [{ name: 'nums', type: 'int[]' }],
  returns: 'int[]',
  unordered: false,
}
function SolutionFields({ s, change }: { s: Signature; change: (solution: Signature) => void }) {
  function types(value: Signature['returns'], set: (v: Signature['returns']) => void) {
    return (
      <select value={value} onChange={(e) => set(e.target.value as Signature['returns'])}>
        <option>int</option>
        <option>int[]</option>
      </select>
    )
  }
  return (
    <>
      <div className="pair">
        <label>
          Tên phương thức
          <input value={s.method} onChange={(e) => change({ ...s, method: e.target.value })} />
        </label>
        <label>
          Kiểu trả về{types(s.returns, (returns) => change({ ...s, returns, unordered: false }))}
        </label>
      </div>
      {s.params.map((param, i) => {
        const edit = (next: typeof param) =>
          change({ ...s, params: s.params.map((p, j) => (i === j ? next : p)) })
        return (
          <div className="row" key={i}>
            <label>
              Tham số {i + 1}
              <input value={param.name} onChange={(e) => edit({ ...param, name: e.target.value })} />
            </label>
            <label>
              Kiểu {i + 1}
              {types(param.type, (type) => edit({ ...param, type }))}
            </label>
            <button
              aria-label={'Xóa tham số ' + (i + 1)}
              disabled={s.params.length === 1}
              onClick={() => change({ ...s, params: s.params.filter((_, j) => j !== i) })}
            >
              <Trash2 />
            </button>
          </div>
        )
      })}
      <div className="row">
        <button
          disabled={s.params.length >= 12}
          onClick={() => change({ ...s, params: [...s.params, { name: '', type: 'int' }] })}
        >
          <Plus />
          Thêm tham số
        </button>
        {s.returns === 'int[]' && (
          <label>
            <input
              type="checkbox"
              checked={s.unordered}
              onChange={(e) => change({ ...s, unordered: e.target.checked })}
            />
            Bỏ qua thứ tự kết quả
          </label>
        )}
      </div>
    </>
  )
}
export function reorder<T>(items: T[], from: number, to: number) {
  const list = [...items]
  list.splice(to, 0, ...list.splice(from, 1))
  return list
}
export function ProblemForm() {
  const { problems, refresh } = useApp(),
    { id } = useParams(),
    nav = useNavigate()
  const original = problems.find((p) => p.id === Number(id)) || initialProblem
  const [p, set] = useState(original),
    [auto, slugify] = useState(!id),
    drag = useRef(0)
  const { busy, run, error } = useAction()
  useDirty(p !== original && JSON.stringify(p) !== JSON.stringify(original))
  if (id && !original.id) return <Missing />
  function update(fields: Partial<Problem>) {
    set({ ...p, ...fields })
  }
  const starter = p.solution ? templates(p.solution) : p
  const sum = p.tests.reduce((s, t) => s + t.weight, 0)
  function save(status: Problem['status'], duplicate = false) {
    if (status !== 'DRAFT' && !confirm('Xác nhận chuyển đề sang ' + labels[status] + '?')) return
    run(async () => {
      const { id } = await api<{ id: number }>('problems', {
        ...p,
        cpp: starter.cpp,
        py: starter.py,
        status,
        ...(duplicate ? { id: 0, slug: p.slug + '-' + Date.now(), title: p.title + ' (bản sao)' } : {}),
      })
      await refresh()
      set({ ...p, cpp: starter.cpp, py: starter.py, status, id })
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
                onChange={(e) => update({ difficulty: e.target.value as Problem['difficulty'] })}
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
              <input
                type="number"
                value={p.memory}
                onChange={(e) => update({ memory: +e.target.value })}
              />
            </label>
          </div>
          <div className="row">
            {(['cpp', 'py'] as const).map((l) => (
              <label key={l}>
                <input
                  type="checkbox"
                  checked={p.languages.includes(l)}
                  onChange={(e) =>
                    update({
                      languages: e.target.checked
                        ? [...p.languages, l]
                        : p.languages.filter((x) => x !== l),
                    })
                  }
                />
                {lang(l)}
              </label>
            ))}
            {!p.solution && (
              <label>
                <input
                  type="checkbox"
                  checked={p.exact}
                  onChange={(e) => update({ exact: e.target.checked })}
                />
                So khớp chính xác
              </label>
            )}
          </div>
          <label>
            Cách chấm
            <select
              value={p.solution ? 'solution' : 'stdio'}
              onChange={(e) =>
                update(
                  e.target.value === 'solution'
                    ? { solution: defaultSolution }
                    : {
                        solution: undefined,
                        ...(original.solution ? { cpp: initialProblem.cpp, py: initialProblem.py } : {}),
                      },
                )
              }
            >
              <option value="stdio">Đọc và ghi chuẩn (stdin/stdout)</option>
              <option value="solution">Phương thức của Solution</option>
            </select>
          </label>
          {p.solution && (
            <>
              <button
                onClick={() => {
                  if (
                    JSON.stringify(p.solution) === JSON.stringify(defaultSolution) ||
                    confirm('Thay phương thức, tham số và quy tắc so sánh hiện tại bằng mẫu Two Sum?')
                  )
                    update({ solution: twoSum })
                }}
              >
                Dùng mẫu Two Sum
              </button>
              <SolutionFields s={p.solution} change={(solution) => update({ solution })} />
            </>
          )}
        </section>
        <section id="s1" className="panel pair">
          <label>
            Nội dung Markdown
            <textarea
              rows={14}
              value={p.statement}
              onChange={(e) => update({ statement: e.target.value })}
            />
          </label>
          <div>
            <h3>Xem trước</h3>
            <Statement p={p} />
          </div>
        </section>
        <section className="panel stack" id="s2">
          <h2>Test case · Tổng trọng số {sum}</h2>
          {p.solution ? (
            <p>
              Input gồm mỗi tham số trên một dòng theo thứ tự{' '}
              {p.solution.params.map((p) => p.name).join(', ')}. Dùng số nguyên 32 bit hoặc mảng như
              [2,7,11,15]. Output là giá trị trả về kiểu {p.solution.returns}.
            </p>
          ) : (
            <p>Để trống Input hoặc Output nếu dữ liệu là chuỗi rỗng.</p>
          )}
          {p.tests.map((t, i) => {
            const edit = (patch: Partial<typeof t>) =>
              update({ tests: p.tests.map((x, j) => (i === j ? { ...x, ...patch } : x)) })
            return (
              <div
                key={i}
                className="row test"
                draggable
                onDragStart={() => (drag.current = i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => update({ tests: reorder(p.tests, drag.current, i) })}
              >
                <GripVertical />
                {i + 1}
                <label className="grow">
                  Input
                  <textarea value={t.input} onChange={(e) => edit({ input: e.target.value })} />
                </label>
                <label className="grow">
                  Output
                  <textarea value={t.expected} onChange={(e) => edit({ expected: e.target.value })} />
                </label>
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
                {scoreText(sum ? (t.weight * 100) / sum : 0)}%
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
                  tests: [...p.tests, { input: '', expected: '', sample: !p.tests.length, weight: 1 }],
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
                    if (tests.length * 2 !== files.length)
                      throw Error('Kiểm tra lại từng cặp .in và .out')
                    update({ tests: [...p.tests, ...tests] })
                  })
                }}
              />
            </label>
          </div>
        </section>
        <section className="panel pair" id="s3">
          {(['cpp', 'py'] as const).map((l) => (
            <label key={l}>
              Mã mẫu {lang(l)}
              <textarea
                rows={8}
                readOnly={!!p.solution}
                value={starter[l]}
                onChange={(e) => update({ [l]: e.target.value })}
              />
            </label>
          ))}
        </section>
      </div>
      <fieldset disabled={busy} className="row footer">
        {error}
        {p.status === 'DRAFT' && <button onClick={() => save('DRAFT')}>Lưu nháp</button>}
        {id && p.status !== 'ARCHIVED' && <button onClick={() => save('ARCHIVED')}>Lưu trữ</button>}
        {p.status !== 'ARCHIVED' && <button onClick={() => save('PUBLIC')}>Công khai</button>}
        <Button onClick={() => save('PRIVATE')}>
          {p.status === 'ARCHIVED' ? 'Khôi phục' : 'Xuất bản riêng tư'}
        </Button>
      </fieldset>
    </>
  )
}
