import { useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Modal } from './ui'
import { confirmAction, notify } from './dialogs'
import { readCases, exportCases, type Preview, type Test } from './test-cases'
import './case-transfer.css'

function issues(tests: Test[]) {
  const errors: string[] = [],
    warnings: string[] = []
  if (!tests.length) errors.push('Cần ít nhất một test.')
  if (tests.length > 100) errors.push('Mỗi đề có tối đa 100 test.')
  const seen = new Map<string, number>()
  tests.forEach((t, i) => {
    const prefix = 'Test ' + (i + 1)
    if (!Number.isInteger(t.weight) || t.weight < 0 || t.weight > 100000)
      errors.push(prefix + ' cần trọng số nguyên từ 0 đến 100000.')
    if (!t.input && !t.emptyInput) errors.push(prefix + ' cần xác nhận Input rỗng.')
    if (!t.expected && !t.emptyOutput) errors.push(prefix + ' cần xác nhận Output rỗng.')
    const key = JSON.stringify([t.input, t.expected])
    if (seen.has(key)) warnings.push(prefix + ' trùng nội dung với test ' + seen.get(key) + '.')
    else seen.set(key, i + 1)
  })
  if (!tests.some((t) => t.sample)) warnings.push('Không có test mẫu công khai.')
  if (!tests.some((t) => !t.sample)) warnings.push('Không có test ẩn.')
  const total = tests.reduce((n, t) => n + t.weight, 0)
  if (total === 0) warnings.push('Tổng trọng số bằng 0.')
  return { errors, warnings, total }
}

function Review({
  preview,
  tests,
  close,
  apply,
}: {
  preview: Preview
  tests: Test[]
  close: () => void
  apply: (tests: Test[]) => void
}) {
  const [rows, setRows] = useState(preview.rows)
  const [replace, setReplace] = useState(false)
  const next = [...(replace ? [] : tests), ...rows.map((r) => r.test)]
  const { errors, warnings, total } = issues(next)
  const problems = [...preview.errors, ...errors]
  const edit = (i: number, patch: Partial<Test>) =>
    setRows(rows.map((r, j) => (i === j ? { ...r, test: { ...r.test, ...patch } } : r)))
  const [confirming, confirm] = useState(false)
  function accept() {
    if (!rows.length || problems.length) return
    if (replace && tests.length && !confirming) return confirm(true)
    apply(next)
    close()
    notify('Đã cập nhật test trong bản nháp. Đề chưa được lưu.')
  }
  if (confirming)
    return (
      <Modal title="Thay thế test case" close={() => confirm(false)}>
        <p>
          Thay thế toàn bộ {tests.length} test hiện có bằng {rows.length} test đã chọn?
        </p>
        <div className="row">
          <button autoFocus onClick={() => confirm(false)}>
            Quay lại
          </button>
          <button className="primary" onClick={accept}>
            Xác nhận thay thế
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title="Xem trước test case" close={close}>
      <div className="stack caseReview">
        <div className="row">
          <label>
            <input type="radio" checked={!replace} onChange={() => setReplace(false)} name="caseMode" /> Thêm
            vào {tests.length} test hiện có
          </label>
          <label>
            <input type="radio" checked={replace} onChange={() => setReplace(true)} name="caseMode" /> Thay
            thế
          </label>
        </div>
        <strong aria-live="polite">
          Sau khi nhập · {next.length} test · Tổng trọng số {Number.isFinite(total) ? total : '—'}
        </strong>
        {!!problems.length && (
          <div role="alert" className="caseErrors">
            {problems.map((message, i) => (
              <p key={i}>{message}</p>
            ))}
          </div>
        )}
        {[...new Set([...preview.warnings, ...warnings])].map((w) => (
          <p key={w}>Lưu ý · {w}</p>
        ))}
        {rows.map(({ name, test }, i) => (
          <section key={i} className="panel stack" aria-label={name}>
            <div className="row between">
              <strong>{name}</strong>
              <button aria-label={'Bỏ test ' + name} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                Bỏ test
              </button>
            </div>
            <div className="caseValues">
              {(['input', 'expected'] as const).map((field) => {
                const label = field === 'input' ? 'Input' : 'Output'
                const flag = field === 'input' ? 'emptyInput' : 'emptyOutput'
                return (
                  <div key={field}>
                    <strong>{label}</strong>
                    {test[field] ? (
                      <pre tabIndex={0}>{test[field]}</pre>
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          checked={!!test[flag]}
                          onChange={(e) => edit(i, { [flag]: e.target.checked || undefined })}
                        />
                        {label} rỗng
                      </label>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="row">
              <label>
                Loại test
                <select
                  value={Number(test.sample)}
                  onChange={(e) => edit(i, { sample: e.target.value === '1' })}
                >
                  <option value="1">Công khai</option>
                  <option value="0">Ẩn</option>
                </select>
              </label>
              <label>
                Trọng số
                <input autoComplete="off"
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  value={Number.isNaN(test.weight) ? '' : test.weight}
                  onChange={(e) => edit(i, { weight: e.target.valueAsNumber })}
                />
              </label>
            </div>
          </section>
        ))}
        <div className="row caseActions">
          <button onClick={close}>Hủy</button>
          <button className="primary" disabled={!rows.length || !!problems.length} onClick={accept}>
            Áp dụng
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function CaseTransfer({
  tests,
  slug,
  disabled,
  apply,
}: {
  tests: Test[]
  slug: string
  disabled: boolean
  apply: (tests: Test[]) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const choose = useRef<HTMLButtonElement>(null)
  function closePreview() {
    show(undefined)
    requestAnimationFrame(() => choose.current?.focus())
  }
  const [preview, show] = useState<Preview>()
  const [reading, load] = useState<AbortController>()
  const [writing, write] = useState(false)
  const [error, fail] = useState('')
  const busy = disabled || !!reading || writing
  async function open(files: File[]) {
    if (!files.length || busy) return
    fail('')
    const controller = new AbortController()
    load(controller)
    try {
      const data = await readCases(files, controller.signal)
      if (!controller.signal.aborted) show(data)
    } catch (e) {
      if (!controller.signal.aborted) fail((e as Error).message)
    } finally {
      if (!controller.signal.aborted) load(undefined)
    }
  }
  async function download(format: 'zip' | 'xlsx') {
    fail('')
    const { errors } = issues(tests)
    if (errors.length) return fail(errors.join(' '))
    if (
      tests.some((t) => !t.sample) &&
      !(await confirmAction(
        'Tệp xuất chứa cả dữ liệu test ẩn. Chỉ chia sẻ với người được phép xem.',
        'Xuất cả test ẩn',
      ))
    )
      return
    write(true)
    try {
      const blob = await exportCases(tests, format)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = (slug || 'de-bai') + '-testcases.' + format
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      write(false)
    }
  }
  return (
    <div
      className="stack caseTransfer"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!preview) void open(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="row">
        <Download aria-hidden="true" /> Tải mẫu
        {['01.in', '01.out', 'mau-test-case.zip', 'mau-test-case.xlsx'].map((name) => (
          <a key={name} href={'/templates/' + name} download>
            {name}
          </a>
        ))}
      </div>
      <div className="row">
        <button ref={choose} disabled={busy} onClick={() => picker.current?.click()}>
          <Upload /> Chọn tệp test
        </button>
        <span className="muted">
          Hoặc kéo thả các cặp .in / .out cùng tên, ZIP hoặc Excel (.xlsx) vào đây.
        </span>
        <input
          ref={picker}
          hidden
          multiple
          type="file"
          accept=".in,.out,.zip,.xlsx"
          aria-label="Nhập test case"
          onChange={(e) => {
            const files = Array.from(e.target.files || [])
            e.target.value = ''
            void open(files)
          }}
        />
      </div>
      {!!tests.length && (
        <div className="row">
          {(['zip', 'xlsx'] as const).map((format) => (
            <button key={format} disabled={busy} onClick={() => download(format)}>
              Xuất {format.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {reading && (
        <Modal
          title="Đang đọc test case"
          close={() => {
            reading.abort()
            load(undefined)
          }}
        >
          Đang kiểm tra tệp…
        </Modal>
      )}
      {preview && <Review preview={preview} tests={tests} close={closePreview} apply={apply} />}
    </div>
  )
}
