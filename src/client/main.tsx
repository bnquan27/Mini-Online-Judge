import { createRoot } from 'react-dom/client'
import { useState, useEffect, lazy, Suspense } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import {
  LayoutDashboard,
  BookOpen,
  ClipboardList,
  History,
  Users,
  GraduationCap,
  Trophy,
  Moon,
  Sun,
  PanelLeft,
  LogOut,
  ChevronRight,
  Menu,
  UserRound,
} from 'lucide-react'
import { api, Brand, Context, Missing, type Data } from './ui'
import { Auth } from './auth'
import { Profile } from './profile'
import { Dashboard, Problems, Assignments, HistoryPage, Grades, Rank } from './pages'
import { Students, ProblemForm } from './forms'
import { AssignmentForm } from './assignment'
import type { User } from '../shared/model'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/jetbrains-mono/400.css'
import './style.css'
const Workspace = lazy(() => import('./workspace'))
const skeleton = <div className="loading" aria-label="Đang tải" />
function App() {
  const [u, user] = useState<User>(),
    [data, set] = useState<Data>(),
    [loading, load] = useState(true),
    [err, error] = useState('')
  const [dark, theme] = useState(localStorage.theme === 'dark'),
    [mini, collapse] = useState(false),
    [open, menu] = useState(false)
  const path = useLocation().pathname,
    nav = useNavigate()
  const admin = u?.role === 'instructor',
    base = admin ? '/teacher' : ''
  const workspace =
    /^\/(assignments\/\d+\/)?problems\/\d+$/.test(path) || /^\/submissions\/\d+$/.test(path)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.theme = dark ? 'dark' : 'light'
  }, [dark])
  async function refresh() {
    error('')
    try {
      const me = await api<User>('me')
      if (me.status === 'ACTIVE' && !me.temporary) set(await api<Data>('data'))
      else set(undefined)
      user(me)
    } catch (e) {
      if ((e as Error).message.startsWith('Phiên')) {
        user(undefined)
        set(undefined)
      } else error((e as Error).message)
    } finally {
      load(false)
    }
  }
  async function logout() {
    await api('auth/logout', {})
    user(undefined)
    set(undefined)
    nav('/login')
  }
  useEffect(() => {
    const expired = () => {
      user(undefined)
      set(undefined)
      nav('/login')
    }
    window.addEventListener('expired', expired)
    void refresh()
    return () => window.removeEventListener('expired', expired)
  }, [])
  useEffect(() => {
    menu(false)
    if (!data) return
    const timer = setInterval(refresh, workspace ? 10000 : 15000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [path, !!data, workspace])
  const toggle = (
    <button
      title={dark ? 'Giao diện sáng' : 'Giao diện tối'}
      aria-label="Đổi giao diện"
      onClick={() => theme(!dark)}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  )
  if (loading) return skeleton
  if (err && !data)
    return (
      <div className="empty">
        {err}
        <button onClick={refresh}>Thử lại</button>
      </div>
    )
  if (u && data && path === '/settings') return <Navigate replace to="/profile" />
  if (!u || !data || path === '/change-password') {
    if (!u && !['/login', '/register'].includes(path)) return <Navigate to="/login" replace />
    if (u && !data && path !== (u.temporary ? '/change-password' : '/account/status'))
      return <Navigate to={u.temporary ? '/change-password' : '/account/status'} replace />
    return (
      <>
        <div className="theme">{toggle}</div>
        <Auth key={path} u={u} refresh={refresh} logout={logout} />
      </>
    )
  }
  const links = [
    ['dashboard', 'Tổng quan', LayoutDashboard],
    ...(admin ? [['students', 'Sinh viên', Users] as const] : []),
    ['problems', 'Ngân hàng đề', BookOpen],
    ['assignments', 'Bài thực hành', ClipboardList],
    ['submissions', 'Bài nộp', History],
    ['grades', 'Bảng điểm', GraduationCap],
    ['leaderboard', 'Xếp hạng', Trophy],
  ] as const
  const label =
    path === '/profile' ? 'Hồ sơ cá nhân' : links.find(([k]) => path.startsWith(base + '/' + k))?.[1]
  return (
    <Context.Provider value={{ ...data, user: u, admin, base, dark, refresh, logout }}>
      <div className={workspace ? 'ide' : 'shell ' + (mini ? 'mini ' : '') + (open ? 'show' : '')}>
        {!workspace && (
          <>
            <aside>
              <Brand />
              <nav>
                {links.map(([k, name, Icon]) => (
                  <NavLink key={k} title={name} to={base + '/' + k}>
                    <Icon />
                    <span>{name}</span>
                  </NavLink>
                ))}
              </nav>
              <NavLink to="/profile" title="Hồ sơ cá nhân">
                <UserRound />
                <span>Hồ sơ cá nhân</span>
              </NavLink>
              <button onClick={logout} title="Đăng xuất">
                <LogOut />
                <span>Đăng xuất</span>
              </button>
            </aside>
            {open && <button aria-label="Đóng menu" className="shade" onClick={() => menu(false)} />}
            <header>
              <button
                aria-label="Thu gọn thanh bên"
                onClick={() => (innerWidth < 900 ? menu(!open) : collapse(!mini))}
              >
                {innerWidth < 900 ? <Menu /> : <PanelLeft />}
              </button>
              <span className="crumb">
                {admin ? 'Giảng viên' : 'Sinh viên'}
                <ChevronRight />
                {label}
              </span>
              <div className="grow" />
              {toggle}
              <Link className="identity" to="/profile">
                <i>{u.name.trim().split(/\s+/).at(-1)?.[0] || '?'}</i>
                <span>
                  {u.name}
                  <small>{u.code}</small>
                </span>
              </Link>
            </header>
          </>
        )}
        {err && (
          <div role="alert">
            {err} <button onClick={refresh}>Thử lại</button>
          </div>
        )}
        <main key={path}>
          <Suspense fallback={skeleton}>
            <Routes>
              {['/', '/login', '/register', '/account/status'].map((k) => (
                <Route key={k} path={k} element={<Navigate replace to={base + '/dashboard'} />} />
              ))}
              <Route path={base + '/dashboard'} element={<Dashboard />} />
              <Route path={base + '/problems'} element={<Problems />} />
              <Route path={base + '/assignments/:id?'} element={<Assignments />} />
              <Route path={base + '/submissions'} element={<HistoryPage />} />
              <Route path={base + '/grades/:id?'} element={<Grades />} />
              <Route path={base + '/leaderboard'} element={<Rank />} />
              <Route path="/profile" element={<Profile />} />
              {['/problems/:pid', '/assignments/:aid/problems/:pid', '/submissions/:sid'].map((k) => (
                <Route key={k} path={k} element={<Workspace toggle={toggle} />} />
              ))}
              {admin && (
                <>
                  <Route path="/teacher/students" element={<Students />} />
                  <Route path="/teacher/problems/:id/edit" element={<ProblemForm />} />
                  <Route path="/teacher/problems/new" element={<ProblemForm />} />
                  <Route path="/teacher/assignments/:id/edit" element={<AssignmentForm />} />
                  <Route path="/teacher/assignments/new" element={<AssignmentForm />} />
                </>
              )}
              <Route path="*" element={<Missing />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
)
