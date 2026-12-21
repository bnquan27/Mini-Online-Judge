import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, ArrowRight, Clock3, LockKeyhole, Mail } from 'lucide-react'
import { api, Brand, Button, useAction } from './ui'
import { labels, type User } from '../shared/model'
export function Auth({ u, refresh, logout }: { u?: User; refresh: () => Promise<void>; logout: () => void }) {
  const path = useLocation().pathname,
    nav = useNavigate()
  const register = !u && path === '/register',
    change = u && (u.temporary || path === '/change-password') && u.status === 'ACTIVE',
    status = u && !change
  const [instructor, setInstructor] = useState(false)
  const [show, toggle] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [spaceWarning, warn] = useState(false)
  const { busy, run, error, field, clearError } = useAction()
  function invalid(name: string) {
    if (passwordError === name) return { 'aria-invalid': true, 'aria-describedby': 'password-error' }
    if (name === field) return { 'aria-invalid': true, 'aria-describedby': 'registration-error' }
    if (name === 'password') return { 'aria-describedby': 'password-hint' }
  }
  function feedback(name: string) {
    return name === field && <div id="registration-error">{error}</div>
  }
  return (
    <main className="auth">
      <div className="authBox">
        <Brand />
        <form
          className="stack panel"
          onInvalid={(e) => {
            const input = e.target as HTMLInputElement
            if (!['old', 'password', 'repeat'].includes(input.name)) return
            e.preventDefault()
            if (input === e.currentTarget.querySelector('input:invalid')) {
              setPasswordError(input.name)
              input.focus()
            }
          }}
          onInput={(e) => {
            setPasswordError('')
            if (field === (e.target as HTMLInputElement).name) clearError()
          }}
          onSubmit={(e) => {
            e.preventDefault()
            const b = Object.fromEntries(new FormData(e.currentTarget))
            const secret = String(b.password ?? '')
            delete b.repeat
            warn(!u && !register && secret.trim() !== secret)
            run(async () => {
              await api(change ? 'password' : register ? 'auth/register' : 'auth/login', b)
              nav('/', { replace: true })
              await refresh()
            })
          }}
        >
          <div>
            {status && <Clock3 className="mb-4" />}
            <h1>
              {change
                ? 'Đổi mật khẩu'
                : status
                  ? labels[u.status]
                  : register
                    ? 'Đăng ký tài khoản'
                    : 'Đăng nhập'}
            </h1>
            <p>
              {change
                ? 'Dùng mật khẩu mới để đăng nhập lại.'
                : status
                  ? 'Tài khoản không khả dụng. Vui lòng đăng nhập lại.'
                  : register
                    ? 'Bạn có thể sử dụng tài khoản ngay sau khi đăng ký.'
                    : 'Đăng nhập để tiếp tục luyện tập và làm bài.'}
            </p>
          </div>
          {register && (
            <>
              <label>
                Vai trò
                <select
                  name="role"
                  value={instructor ? 'instructor' : 'student'}
                  onChange={(e) => {
                    setInstructor(e.target.value === 'instructor')
                    clearError()
                  }}
                >
                  <option value="student">Sinh viên</option>
                  <option value="instructor">Giảng viên</option>
                </select>
              </label>
              <label>
                {instructor ? 'Mã giảng viên (không bắt buộc)' : 'Mã số sinh viên'}
                <input
                  key={String(instructor)}
                  required={!instructor}
                  name="code"
                  {...invalid('code')}
                  pattern={'[a-zA-Z0-9_\\-]{1,30}'}
                />
              </label>
              {feedback('code')}
              <label>
                Họ và tên
                <input required minLength={2} name="name" {...invalid('name')} />
              </label>
              {feedback('name')}
            </>
          )}
          {!u && (
            <label>
              Email
              <div className="field">
                <Mail />
                <input
                  required
                  type="email"
                  name="email"
                  {...invalid('email')}
                  autoComplete="email"
                  placeholder="ban@example.com"
                />
              </div>
            </label>
          )}
          {feedback('email')}
          {(!u || change) &&
            [...(change ? ['old'] : []), 'password', ...(register || change ? ['repeat'] : [])].map((k) => (
              <label key={k}>
                {k === 'old'
                  ? 'Mật khẩu hiện tại'
                  : k === 'repeat'
                    ? 'Xác nhận mật khẩu'
                    : change
                      ? 'Mật khẩu mới'
                      : 'Mật khẩu'}
                <div className="field">
                  <LockKeyhole />
                  <input
                    required
                    minLength={8}
                    maxLength={128}
                    type={show ? 'text' : 'password'}
                    placeholder="Tối thiểu 8 ký tự"
                    name={k}
                    {...invalid(k)}
                    autoComplete={k === 'old' || (!register && !change) ? 'current-password' : 'new-password'}
                    onInput={(e) => {
                      const f = e.currentTarget.form!
                      const repeat = f.elements.namedItem('repeat') as HTMLInputElement
                      repeat?.setCustomValidity(
                        repeat.value !== f.password.value ? 'Mật khẩu chưa khớp.' : '',
                      )
                    }}
                  />
                  {k === 'password' && (
                    <button
                      type="button"
                      aria-label="Hiện hoặc ẩn mật khẩu"
                      aria-pressed={show}
                      onClick={() => toggle(!show)}
                    >
                      {show ? <EyeOff /> : <Eye />}
                    </button>
                  )}
                </div>
              </label>
            ))}
          {!status && passwordError !== 'password' && (
            <small id="password-hint">Mật khẩu{change ? ' mới' : ''} tối thiểu 8 ký tự.</small>
          )}
          {passwordError && (
            <p id="password-error" role="alert">
              {passwordError === 'repeat' ? 'Mật khẩu chưa khớp.' : 'Mật khẩu phải có ít nhất 8 ký tự.'}
            </p>
          )}
          {feedback('password')}
          {error && spaceWarning ? (
            <p role="alert">
              Mật khẩu có khoảng trắng ở đầu hoặc cuối. Hãy kiểm tra lại trước khi đăng nhập.
            </p>
          ) : (
            !field && error
          )}
          {!status && (
            <Button disabled={busy}>
              {busy ? 'Đang xử lý…' : change ? 'Đổi mật khẩu' : register ? 'Đăng ký' : 'Đăng nhập'}
              <ArrowRight />
            </Button>
          )}
          {import.meta.env.VITE_LOCAL_DEMO === 'true' &&
            location.hostname === 'localhost' &&
            !u &&
            !register && (
              <fieldset className="demoAccounts" disabled={busy}>
                <legend>Điền sẵn tài khoản demo</legend>
                <div className="pair">
                  {(['student', 'teacher'] as const).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={(event) => {
                        const form = event.currentTarget.form!
                        form.email.value = role + '@demo.vn'
                        form.password.value = 'MiniJudge@123'
                        toggle(false)
                        clearError()
                        warn(false)
                        form.querySelector<HTMLButtonElement>('button.primary')?.focus()
                      }}
                    >
                      {role === 'student' ? 'Sinh viên' : 'Giảng viên'}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          {!u ? (
            <p className="text-center">
              {register ? 'Đã có tài khoản? ' : 'Chưa có tài khoản? '}
              <Link to={register ? '/login' : '/register'}>{register ? 'Đăng nhập' : 'Đăng ký'}</Link>
            </p>
          ) : (
            <div className="row between">
              {!u.temporary && u.status === 'ACTIVE' && <Link to="/">Tổng quan</Link>}
              {status && (
                <button type="button" onClick={refresh}>
                  Kiểm tra lại
                </button>
              )}
              <button type="button" onClick={logout}>
                Đăng xuất
              </button>
            </div>
          )}
        </form>
      </div>
    </main>
  )
}
