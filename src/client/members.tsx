import { useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import {
  api,
  Button,
  ClassLoad,
  ClassPager,
  Empty,
  Modal,
  useAction,
  useApp,
  useClassQuery,
  type ResultPage,
} from './ui'
type Member = { studentId: number; name: string; code: string; email: string; status: string }
type Identifier = { code?: string; email?: string }
type Row = { line: number; identity: Identifier; message: string | null }
const tabs = { ACTIVE: 'Đã tham gia', REQUESTED: 'Chờ duyệt', INVITED: 'Đã mời' }
const actions = { approve: 'Duyệt', reject: 'Từ chối', remove: 'Loại khỏi lớp', revoke: 'Thu hồi' }
type Action = keyof typeof actions
type Props = { path: string; close: () => void; reload: () => Promise<void> }

function InviteStudentDialog({ path, close, reload }: Props) {
  const action = useAction()
  return (
    <Modal title="Mời sinh viên" close={close}>
      <form autoComplete="off"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const value = String(new FormData(e.currentTarget).get('identifier')).trim()
          void action.run(async () => {
            try {
              await api(path + '/invite', value.includes('@') ? { email: value } : { code: value })
              close()
            } finally {
              await reload()
            }
          })
        }}
      >
        <label>
          MSSV hoặc email
          <input autoComplete="off" name="identifier" required autoFocus maxLength={254} />
        </label>
        {action.error}
        <Button disabled={action.busy}>Gửi lời mời</Button>
      </form>
    </Modal>
  )
}

function ImportInvitations({ path, close, reload }: Props) {
  const [rows, setRows] = useState<Row[]>([])
  const action = useAction()
  async function preview(file: File) {
    setRows([])
    const Excel = await import('exceljs')
    const book = new Excel.Workbook()
    try {
      await book.xlsx.load(await file.arrayBuffer())
    } catch {
      throw Error('Không đọc được tệp Excel. Hãy kiểm tra tệp và lưu lại ở định dạng .xlsx.')
    }
    const sheet = book.worksheets[0]
    if (!sheet || sheet.rowCount < 2 || sheet.rowCount > 501)
      throw Error('Cần từ 1 đến 500 dòng dưới tiêu đề.')
    const headers = sheet.getRow(1)
    let code = 0,
      email = 0
    headers.eachCell((cell, column) => {
      const key = cell.text.trim().toUpperCase()
      if ((key === 'MSSV' && code) || (key === 'EMAIL' && email))
        throw Error('Trùng cột ' + (key === 'MSSV' ? 'MSSV' : 'Email') + '. Chỉ giữ một cột cho mỗi định danh.')
      if (key === 'MSSV') code = column
      if (key === 'EMAIL') email = column
    })
    if (!code && !email) throw Error('Cần cột MSSV hoặc Email.')
    const data: Row[] = []
    sheet.eachRow((row, line) => {
      if (line === 1) return
      const cell = code ? row.getCell(code) : undefined
      const c =
        cell && typeof cell.value === 'number' && Number.isInteger(cell.value) && /^0+$/.test(cell.numFmt)
          ? String(cell.value).padStart(cell.numFmt.length, '0')
          : cell?.text.trim() ?? ''
      const e = email ? row.getCell(email).text.trim() : ''
      const invalid =
        !c && !e
          ? 'Thiếu MSSV hoặc email.'
          : c.length > 100 || e.length > 254
            ? 'Định danh quá dài.'
            : null
      data.push({
        line,
        identity: { code: c || undefined, email: e || undefined },
        message: invalid,
      })
    })
    const valid = data.filter((r) => !r.message)
    if (valid.length) {
      const checked = await api<{ message: string | null }[]>(path + '/invite/preview', {
        rows: valid.map((r) => r.identity),
      })
      if (checked.length !== valid.length) throw Error('Chưa kiểm tra đủ các dòng.')
      valid.forEach((r, i) => (r.message = checked[i].message))
    }
    setRows(data)
  }
  const pending = rows.filter((r) => r.message === null)
  async function send() {
    for (const row of pending) {
      let message = 'Đã gửi'
      try {
        await api(path + '/invite', row.identity)
      } catch (e) {
        if ((e as { status?: number }).status === 429) {
          throw Error(
            'Đã đạt giới hạn gửi lời mời. Thử lại sau một phút để gửi tiếp các dòng còn lại.',
          )
        }
        message = (e as Error).message
      }
      setRows((old) => old.map((r) => (r.line === row.line ? { ...r, message } : r)))
    }
    await reload()
  }
  return (
    <Modal
      title="Mời từ Excel"
      close={() => {
        if (!action.busy) close()
      }}
    >
      <div className="stack">
        <label className="excelPicker">
          Tệp .xlsx có cột MSSV hoặc Email
          <span className="btn">Chọn tệp</span>
          <input
            className="sr-only"
            type="file"
            accept=".xlsx"
            disabled={action.busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void action.run(() => preview(file))
            }}
          />
        </label>
        {action.error}
        {!!rows.length && (
          <div className="overflow-auto">
            <table>
              <thead>
                <tr>
                  <th>Dòng</th>
                  <th>Định danh</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line}>
                    <td>{r.line}</td>
                    <td>{[r.identity.code, r.identity.email].filter(Boolean).join(' · ')}</td>
                    <td>{r.message ?? 'Hợp lệ'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!!rows.length && (
          <Button disabled={action.busy || !pending.length} onClick={() => void action.run(send)}>
            Gửi {pending.length} lời mời
          </Button>
        )}
      </div>
    </Modal>
  )
}

export function ClassMembers() {
  const { classroom, refresh } = useApp()
  const [params, setParams] = useSearchParams()
  const status = params.get('status')
  const tab = status === 'REQUESTED' || status === 'INVITED' ? status : 'ACTIVE'
  const counts = {
    ACTIVE: classroom!.memberCount,
    REQUESTED: classroom!.requestedCount ?? 0,
    INVITED: classroom!.invitedCount ?? 0,
  }
  const [query, search] = useState(''),
    [page, setPage] = useState(1)
  const [dialog, show] = useState<'single' | 'excel'>()
  const [selected, select] = useState<number[]>([])
  const [confirm, ask] = useState<{ action: Action; members: Member[] }>()
  const [report, results] = useState<string[]>([])
  const action = useAction()
  const path = 'classes/' + classroom!.id
  const active = classroom!.status === 'ACTIVE'
  const url = (p: number) =>
    path +
    '/members?' +
    new URLSearchParams({ status: tab, query, page: String(p), pageSize: '20' })
  const data = useClassQuery<ResultPage<Member>>(url(page))
  const members = data.value?.items ?? []
  const targets = members.filter((m) => selected.includes(m.studentId))
  function reset() {
    select([])
    results([])
  }
  async function reload() {
    data.retry()
    await refresh()
  }
  async function apply({ action, members }: NonNullable<typeof confirm>, reason: string) {
    const messages: string[] = []
    for (const m of members) {
      try {
        await api(path + '/members/' + m.studentId + '/' + action, reason ? { reason } : {})
        messages.push(m.code + ' · ' + actions[action] + ' thành công')
      } catch (e) {
        messages.push(m.code + ' · ' + (e as Error).message)
      }
    }
    ask(undefined)
    select([])
    results(messages)
    await reload()
  }
  async function download() {
    const Excel = await import('exceljs'),
      book = new Excel.Workbook(),
      sheet = book.addWorksheet(tabs[tab])
    sheet.addRow(['MSSV', 'Họ tên', 'Email', 'Trạng thái'])
    for (let p = 1; ; p++) {
      const batch = await api<ResultPage<Member>>(url(p))
      batch.items.forEach((m) => sheet.addRow([m.code, m.name, m.email, tabs[tab]]))
      if (batch.page * batch.pageSize >= batch.total) break
    }
    sheet.columns.forEach((c) => (c.width = 28))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]))
    link.download = 'thanh-vien-' + classroom!.id + '.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  const command = (a: Action, items: Member[]) => (
    <Button
      variant={a === 'approve' ? 'default' : 'outline'}
      disabled={!items.length || action.busy}
      onClick={() => ask({ action: a, members: items })}
    >
      {actions[a]}
      {items === targets ? ' (' + items.length + ')' : ''}
    </Button>
  )
  const modal = { path, close: () => show(undefined), reload }
  return (
    <div className="stack">
      <div className="row between">
        <h2>Thành viên</h2>
        <div className="row">
          <Button
            variant="outline"
            disabled={!members.length || action.busy}
            onClick={() => void action.run(download)}
          >
            Xuất danh sách
          </Button>
          {active && (
            <>
              <Button variant="outline" onClick={() => show('excel')}>
                Mời từ Excel
              </Button>
              <Button onClick={() => show('single')}>Mời sinh viên</Button>
            </>
          )}
        </div>
      </div>
      <div className="row">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
          <button
            key={k}
            className={tab === k ? 'selected' : ''}
            aria-pressed={tab === k}
            aria-label={tabs[k]}
            aria-description={counts[k] + ' sinh viên'}
            onClick={() => {
              setParams({ status: k }, { replace: true })
              setPage(1)
              reset()
            }}
          >
            {tabs[k]} ({counts[k]})
          </button>
        ))}
      </div>
      <div className="row">
        <input autoComplete="off"
          type="search"
          className="class-filter"
          aria-label="Tìm thành viên"
          placeholder="MSSV hoặc họ tên"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            setPage(1)
            reset()
          }}
        />
        {tab === 'REQUESTED' && active && (
          <>
            {command('approve', targets)}
            {command('reject', targets)}
          </>
        )}
      </div>
      {action.error}
      {!!report.length && (
        <div role="status">
          {report.map((r) => (
            <p key={r}>{r}</p>
          ))}
        </div>
      )}
      {!data.value ? (
        <ClassLoad {...data} />
      ) : !members.length ? (
        <Empty>
          {query.trim()
            ? 'Không có sinh viên phù hợp.'
            : tab === 'ACTIVE'
              ? active
                ? 'Lớp chưa có sinh viên. Chọn “Mời sinh viên” để gửi lời mời.'
                : 'Lớp chưa có sinh viên.'
              : tab === 'REQUESTED'
                ? 'Không có yêu cầu chờ duyệt.'
                : 'Không có lời mời đang chờ.'}
        </Empty>
      ) : (
        <div className="pane overflow-auto">
          <table className="memberTable">
            <thead>
              <tr>
                <th>MSSV</th>
                <th>Họ tên</th>
                <th>Email</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.studentId}>
                  <td data-label="MSSV">
                    {tab === 'REQUESTED' && active && (
                      <input
                        type="checkbox"
                        aria-label={'Chọn ' + m.code}
                        checked={selected.includes(m.studentId)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...selected, m.studentId]
                              : selected.filter((id) => id !== m.studentId),
                          )
                        }
                      />
                    )}
                    {m.code}
                  </td>
                  <td data-label="Họ tên">{m.name}</td>
                  <td data-label="Email">{m.email}</td>
                  <td data-label="Thao tác">
                    {active && (
                      <div className="row">
                        {tab === 'REQUESTED' ? (
                          <>
                            {command('approve', [m])}
                            {command('reject', [m])}
                          </>
                        ) : (
                          command(tab === 'ACTIVE' ? 'remove' : 'revoke', [m])
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.value && (
        <ClassPager
          {...data.value}
          onPage={(p) => {
            reset()
            setPage(p)
          }}
        />
      )}
      {dialog === 'single' && <InviteStudentDialog {...modal} />}
      {dialog === 'excel' && <ImportInvitations {...modal} />}
      {confirm && (
        <Modal title={actions[confirm.action]} close={() => ask(undefined)}>
          <form autoComplete="off"
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const reason = String(new FormData(e.currentTarget).get('reason') || '').trim()
              void action.run(() => apply(confirm, reason))
            }}
          >
            <p>{confirm.members.map((m) => m.code + ' · ' + m.name).join(', ')}</p>
            {['reject', 'remove'].includes(confirm.action) && (
              <label>
                Lý do
                <textarea autoComplete="off" name="reason" maxLength={500} />
              </label>
            )}
            <Button disabled={action.busy}>Xác nhận</Button>
          </form>
        </Modal>
      )}
    </div>
  )
}
