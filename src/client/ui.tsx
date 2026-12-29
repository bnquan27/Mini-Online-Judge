import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
  type ComponentProps,
} from 'react'
import { Link, useNavigationType, useSearchParams } from 'react-router-dom'
import { Search, ChevronLeft, ChevronRight, Inbox, Terminal, X } from 'lucide-react'
import { cva } from 'class-variance-authority'
import * as Dialog from '@radix-ui/react-dialog'
import { labels, requestByteLimit, type User, type Problem, type Assignment, type Job } from '../shared/model'
import type { ClassData, ClassSummary } from '../shared/classes'
export type { ClassSummary }
export type Data = {
  attemptsUsed: ClassData['attemptsUsed']
  classroom?: ClassData['classroom']
  classes?: (Pick<ClassSummary, 'id' | 'name' | 'code' | 'status'> & { ownerId?: number })[]
  unreadCount?: number
  invitationCount?: number
  requestCount?: number
  offline: boolean
  received?: number
  now: number
  users: User[]
  problems: (Problem & { ownerId?: number | null })[]
  assignments: Assignment[]
  jobs: Job[]
  ranks: Record<string, { name: string; rank: number; self: boolean; values: number[] }[]>
}
export type State = Data & {
  user: User
  admin: boolean
  dark: boolean
  base: string
  refresh: () => Promise<void>
  logout: () => void
}
export const Context = createContext<State>(null!)
export const useApp = () => useContext(Context)
export function serverTime({now, received}: Pick<Data, 'now' | 'received'>) {
  return received !== undefined && now ? now + performance.now() - received : Date.now()
}
export async function api<T = unknown>(path: string, body?: unknown, method?: 'DELETE'): Promise<T> {
  const json = JSON.stringify(body)
  if (path === 'problems' && json && new Blob([json]).size > requestByteLimit)
    throw Error('Dữ liệu đề vượt 16.000.000 byte. Hãy giảm kích thước hoặc số lượng test trước khi lưu.')
  let r: Response
  try {
    r = await fetch(
      '/api/' + path,
      body === undefined
        ? { method }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: json,
          },
    )
  } catch {
    throw Error('Mất kết nối. Hãy kiểm tra mạng và thử lại.')
  }
  if (r.status === 401 && path !== 'me') window.dispatchEvent(new Event('expired'))
  const result = await r.json()
  if (!r.ok)
    throw Object.assign(Error(result.message || 'Không thể tải dữ liệu.'), {
      status: r.status,
      field: result.field,
    })
  return result
}
export const date = (t: number) =>
  new Date(t).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  })
export function useAction() {
  const [busy, set] = useState(false),
    [error, err] = useState<{ message: string; field?: string }>()
  async function run(fn: () => Promise<void>) {
    if (busy) return
    set(true)
    err(undefined)
    try {
      await fn()
    } catch (e) {
      err(e as Error)
    } finally {
      set(false)
    }
  }
  return {
    busy,
    run,
    clearError: () => err(undefined),
    field: error?.field,
    error: error && <p role="alert">{error.message}</p>,
  }
}
export function Brand() {
  return (
    <Link className="brand" to="/">
      <i>
        <Terminal size={22} strokeWidth={2.8} />
      </i>
      <strong>
        Mini<span>Judge</span>
      </strong>
    </Link>
  )
}
const variants = cva('button', {
  variants: { variant: { default: 'primary', outline: 'outlineButton', ghost: 'ghost' } },
  defaultVariants: { variant: 'default' },
})
export function Button({
  variant,
  className,
  ...props
}: ComponentProps<'button'> & { variant?: 'default' | 'outline' | 'ghost' }) {
  return <button className={variants({ variant, className })} {...props} />
}
export function Badge({ value }: { value: string }) {
  return (
    <span className="badge" data-value={value}>
      {labels[value] || value}
    </span>
  )
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const [trigger] = useState(() => document.activeElement)
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content
          onCloseAutoFocus={(e) => {
            if (trigger instanceof HTMLElement && trigger.isConnected) {
              e.preventDefault()
              trigger.focus()
            }
          }}
          className="dialog panel"
          aria-describedby={undefined}
        >
          <div className="row between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label="Đóng">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Heading({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="row between heading">
      <div>
        <h1>{title}</h1>
        {hint && <p>{hint}</p>}
      </div>
      <div className="row">{children}</div>
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={30} />
      {children}
    </div>
  )
}
export function Missing() {
  return (
    <Empty>
      Không tìm thấy nội dung hoặc bạn chưa được cấp quyền.<Link to="/">Về tổng quan</Link>
    </Empty>
  )
}
export function catalogQuery(search: unknown) {
  return typeof search === 'string' && /^\?[^#]*$/.test(search) ? search : ''
}
export function Grid<T>({
  items,
  columns,
  className = '',
  render,
  search,
  searchId,
  filters = {},
  filterLabels,
  action,
  empty = 'Chưa có dữ liệu.',
  extra,
}: {
  items: T[]
  className?: string
  columns: string[]
  render: (v: T) => ReactNode[]
  search?: (v: T) => string
  searchId?: (v: T) => number
  filters?: Record<string, (v: T) => string | string[]>
  filterLabels?: Record<string, (value: string) => string>
  action?: (v: T) => void
  empty?: string
  extra?: ReactNode
}) {
  const [params, set] = useSearchParams()
  function change(k: string, v: string) {
    const p = new URLSearchParams(params)
    p.delete('page')
    if (v) p.set(k, v)
    else p.delete(k)
    set(p, { replace: true })
  }
  const urlTerm = params.get('q') || ''
  const navigation = useNavigationType()
  const [term, query] = useState(urlTerm)
  const [debounced, delay] = useState(term)
  useEffect(() => {
    if (navigation === 'POP') {
      query(urlTerm)
      delay(urlTerm)
    }
  }, [navigation, urlTerm])
  useEffect(() => {
    const id = setTimeout(() => delay(term), 180)
    return () => clearTimeout(id)
  }, [term])
  const termToMatch = debounced.trim().toLowerCase()
  const id = searchId && /^#?(\d+)$/.exec(termToMatch)?.[1]
  const options = Object.entries(filters).map(([k, f]) => {
    const values = new Set(items.flatMap(f).filter(Boolean))
    const selected = params.get(k) || ''
    return { k, f, values, value: values.has(selected) ? selected : '' }
  })
  const filtered = items.filter((x) =>
    options.every(({ f, value }) => {
      if (!value) return true
      const field = f(x)
      return Array.isArray(field) ? field.includes(value) : field === value
    }),
  )
  const byId = id && searchId && (termToMatch.startsWith('#') || filtered.some((x) => searchId(x) === Number(id)))
  const rows = filtered.filter((x) =>
    byId && searchId
      ? searchId(x) === Number(id)
      : !search || search(x).toLowerCase().includes(termToMatch),
  )
  const pages = Math.max(1, Math.ceil(rows.length / 12)),
    page = Math.min(pages, Math.max(1, Number(params.get('page')) || 1))
  return (
    <div className={'panel gridbox ' + className}>
      {(search || extra || Object.keys(filters).length > 0) && (
        <div className="row tools">
          {search && (
            <label className="search">
              <Search />
              <input autoComplete="off"
                type="search"
                aria-label="Tìm kiếm"
                placeholder={searchId ? 'Tên đề hoặc #mã bài nộp' : 'Tìm kiếm'}
                value={term}
                onChange={(e) => {
                  query(e.target.value)
                  change('q', e.target.value)
                }}
              />
            </label>
          )}
          {options.map(({ k, values, value }) => (
            <select
              aria-label={k}
              key={k}
              value={value}
              onChange={(e) => change(k, e.target.value)}
            >
              <option value="">{k}</option>
              {[...values].map((v) => (
                <option key={v} value={v}>
                  {filterLabels?.[k]?.(v) ?? labels[v] ?? v}
                </option>
              ))}
            </select>
          ))}
          {extra}
        </div>
      )}
      {rows.length ? (
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                {columns.map((v, i) => (
                  <th key={i}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice((page - 1) * 12, page * 12).map((v, i) => (
                <tr key={i} className={action ? 'clickable' : ''} onClick={() => action?.(v)}>
                  {render(v).map((cell, k) => (
                    <td key={k} data-label={columns[k]}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>
          {items.length ? (
            <>
              Không có kết quả phù hợp.
              <button
                onClick={() => {
                  set({})
                  query('')
                }}
              >
                Xóa bộ lọc
              </button>
            </>
          ) : (
            empty
          )}
        </Empty>
      )}
      {pages > 1 && (
        <div className="row tools">
          <button
            aria-label="Trước"
            disabled={page === 1}
            onClick={() => change('page', String(page - 1))}
          >
            <ChevronLeft />
          </button>
          {page} / {pages}
          <button
            aria-label="Sau"
            disabled={page === pages}
            onClick={() => change('page', String(page + 1))}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  )
}

export function useClassQuery<T>(path: string) {
  const { user, now } = useApp()
  const key = user.id + ':' + path
  const [state, set] = useState<{ key: string; value?: T; error?: string }>()
  const [version, reload] = useState(0)
  useEffect(() => {
    let current = true
    if (path)
      api<T>(path).then(
        (value) => {
          if (current) set({ key, value })
        },
        (e) => {
          if (current) set({ key, error: e.message })
        },
      )
    return () => {
      current = false
    }
  }, [key, path, now, version])
  return {
    value: state?.key === key ? state.value : undefined,
    error: state?.key === key ? state.error : undefined,
    retry: () => reload((v) => v + 1),
  }
}

export function ClassLoad({ error, retry }: { error?: string; retry: () => void }) {
  return error ? (
    <Empty>
      <p role="alert">{error}</p>
      <Button onClick={retry}>Thử lại</Button>
    </Empty>
  ) : (
    <div className="loading" role="status">
      Đang tải…
    </div>
  )
}

export type ResultPage<T> = { items: T[]; total: number; page: number; pageSize: number }
export function ClassPager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number
  pageSize: number
  total: number
  onPage: (p: number) => void
}) {
  return total <= pageSize && page === 1 ? null : (
    <div className="row">
      <Button variant="outline" disabled={page === 1} onClick={() => onPage(page - 1)}>
        Trang trước
      </Button>
      <span>
        Trang {page} / {Math.max(1, Math.ceil(total / pageSize))}
      </span>
      <Button
        variant="outline"
        disabled={page * pageSize >= total}
        onClick={() => onPage(page + 1)}
      >
        Trang sau
      </Button>
    </div>
  )
}
