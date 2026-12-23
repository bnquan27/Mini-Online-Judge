import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Hash,
  KeyRound,
  LockKeyhole,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { api, Badge, Button, Heading, useAction, useApp } from './ui'
import { useDirty } from './forms'

export function Profile() {
  const { user, admin, refresh } = useApp()
  const nav = useNavigate()

  const [email, setEmail] = useState(user.email)
  const [saved, setSaved] = useState(false)

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const repeatRef = useRef<HTMLInputElement>(null)

  const contact = useAction()
  const security = useAction()

  useEffect(() => {
    setEmail(user.email)
  }, [user.email])

  const emailDirty = email.trim().toLowerCase() !== user.email.toLowerCase()
  useDirty(emailDirty && !security.busy)

  const initial = user.name.trim().split(/\s+/).at(-1)?.[0]?.toUpperCase() || '?'
  const roleLabel = admin ? 'Giảng viên' : 'Sinh viên'
  const codeLabel = admin ? 'Mã giảng viên' : 'Mã số sinh viên'

  function syncRepeatValidity(next: string, repeat: string) {
    repeatRef.current?.setCustomValidity(repeat && repeat !== next ? 'Mật khẩu chưa khớp.' : '')
  }

  return (
    <div className="profilePage">
      <Heading title="Hồ sơ cá nhân" />

      <div className="profileGrid">
        <section className="panel profileCard" aria-label="Thông tin tài khoản">
          <div className="profileCover" aria-hidden="true" />
          <div className="profileHero">
            <div className="profileAvatar" aria-hidden="true">
              {initial}
            </div>
            <h2>{user.name}</h2>
            <p className="profileSub">
              {user.code && `${user.code} · `}
              {roleLabel}
            </p>
            <div className="profileBadges">
              <Badge value={user.status} />
              <span className="badge profileRole">
                {admin ? <ShieldCheck /> : <GraduationCap />}
                {roleLabel}
              </span>
            </div>
          </div>

          <dl className="profileMeta">
            <div>
              <dt>
                <Hash />
                {codeLabel}
              </dt>
              <dd className="mono">{user.code || 'Chưa cung cấp'}</dd>
            </div>
            <div>
              <dt>
                <UserRound />
                Họ và tên
              </dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>
                <ShieldCheck />
                Vai trò
              </dt>
              <dd>{roleLabel}</dd>
            </div>
            <div>
              <dt>
                <Mail />
                Email hiện tại
              </dt>
              <dd>{user.email}</dd>
            </div>
          </dl>
        </section>

        <div className="stack profileForms">
          <section className="panel profileSection">
            <div className="sectionHead">
              <span className="sectionIcon" aria-hidden="true">
                <Mail />
              </span>
              <h2>Thông tin liên hệ</h2>
            </div>

            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                setSaved(false)
                contact.run(async () => {
                  const normalized = email.trim().toLowerCase()
                  await api('profile', { email: normalized })
                  setEmail(normalized)
                  await refresh()
                  setSaved(true)
                })
              }}
            >
              <label>
                Email
                <div className="field">
                  <Mail />
                  <input
                    required
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      setSaved(false)
                      contact.clearError()
                    }}
                    placeholder="ban@example.com"
                  />
                </div>
              </label>

              {saved && (
                <div className="profileSuccess" role="status">
                  <CheckCircle2 />
                  <span>Đã cập nhật thông tin hồ sơ.</span>
                </div>
              )}
              {contact.error}

              <div className="row">
                <Button disabled={contact.busy}>
                  <Save />
                  {contact.busy ? 'Đang lưu…' : 'Lưu hồ sơ'}
                </Button>
                {emailDirty && (
                  <button
                    type="button"
                    disabled={contact.busy}
                    onClick={() => {
                      setEmail(user.email)
                      setSaved(false)
                      contact.clearError()
                    }}
                  >
                    <RotateCcw />
                    Hoàn tác
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="panel profileSection">
            <div className="sectionHead">
              <span className="sectionIcon" aria-hidden="true">
                <KeyRound />
              </span>
              <h2>Đổi mật khẩu</h2>
            </div>

            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                if (repeatPassword !== newPassword) {
                  syncRepeatValidity(newPassword, repeatPassword)
                  repeatRef.current?.reportValidity()
                  return
                }
                security.run(async () => {
                  await api('password', { old: oldPassword, password: newPassword })
                  await refresh()
                  nav('/login', { replace: true })
                })
              }}
            >
              <label>
                Mật khẩu hiện tại
                <div className="field">
                  <LockKeyhole />
                  <input
                    required
                    minLength={8}
                    maxLength={128}
                    type={showPassword ? 'text' : 'password'}
                    name="old"
                    autoComplete="current-password"
                    placeholder="Nhập mật khẩu hiện tại"
                    value={oldPassword}
                    onChange={(e) => {
                      setOldPassword(e.target.value)
                      security.clearError()
                    }}
                  />
                </div>
              </label>

              <div className="pair">
                <label>
                  Mật khẩu mới
                  <div className="field">
                    <LockKeyhole />
                    <input
                      required
                      minLength={8}
                      maxLength={128}
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="new-password"
                      placeholder="Tối thiểu 8 ký tự"
                      value={newPassword}
                      onChange={(e) => {
                        const value = e.target.value
                        setNewPassword(value)
                        syncRepeatValidity(value, repeatPassword)
                        security.clearError()
                      }}
                    />
                    <button
                      type="button"
                      aria-label="Hiện hoặc ẩn mật khẩu"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                </label>

                <label>
                  Xác nhận mật khẩu
                  <div className="field">
                    <LockKeyhole />
                    <input
                      ref={repeatRef}
                      required
                      minLength={8}
                      maxLength={128}
                      type={showPassword ? 'text' : 'password'}
                      name="repeat"
                      autoComplete="new-password"
                      placeholder="Nhập lại mật khẩu mới"
                      value={repeatPassword}
                      onChange={(e) => {
                        const value = e.target.value
                        setRepeatPassword(value)
                        syncRepeatValidity(newPassword, value)
                        security.clearError()
                      }}
                    />
                  </div>
                </label>
              </div>

              {security.error}

              <div className="row">
                <Button disabled={security.busy}>
                  <KeyRound />
                  {security.busy ? 'Đang cập nhật…' : 'Đổi mật khẩu'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}
