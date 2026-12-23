import * as Dialog from '@radix-ui/react-dialog'
import { Dialogs } from './dialogs'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  RouterProvider,
  Routes,
  Route,
  Link,
  NavLink,
  Navigate,
  useLocation,
  useParams,
  useNavigate,
} from 'react-router-dom'
import {
  LayoutDashboard,
  BookOpen,
  History,
  Mail,
  Search,
  Send,
  School,
  Trophy,
  Moon,
  Sun,
  PanelLeft,
  LogOut,
  ChevronRight,
  Menu,
  UserRound,
} from 'lucide-react'
import { api, catalogQuery, useApp, Brand, Context, Missing, type Data } from './ui'
import { ClassMembers } from './members'
import { DiscoverClasses } from './discover'
import { ClassesPage, ClassForm, ClassDetail, ClassOverview, ClassSettings } from './classes'
import { Auth } from './auth'
import { Bell } from 'lucide-react'
import { NotificationBell, Notifications } from './notifications'
import { Profile } from './profile'
import { Problems, Assignments, HistoryPage, Grades, Rank } from './pages'
import { ProblemForm } from './forms'
import { AssignmentForm } from './assignment'
import type { User } from '../shared/model'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/jetbrains-mono/400.css'
import './style.css'
const Workspace = lazy(() => import('./workspace'))
const skeleton = (
  <div className="loading" role="status">
    Đang tải…
  </div>
)
function LegacyAssignment({ grades = false, edit = false }: { grades?: boolean; edit?: boolean }) {
  const { base, assignments, classes } = useApp(),
    { id } = useParams()
  if (!id) return <Navigate replace to={base + '/classes'} />
  const classId = assignments.find((a) => a.id === Number(id))?.classId
  if (!classId || !classes?.some((c) => c.id === classId)) return <Missing />
  return (
    <Navigate
      replace
      to={
        base +
        '/classes/' +
        classId +
        (grades ? '/grades/' : '/assignments/') +
        id +
        (edit ? '/edit' : '')
      }
    />
  )
}
function OwnedProblemForm() {
  const { problems, user } = useApp(),
    { id } = useParams()
  return problems.some((p) => p.id === Number(id) && p.ownerId === user.id) ? <ProblemForm /> : <Missing />
}
function ClassAssignmentForm() {
  const { classroom, assignments } = useApp(),
    { id } = useParams()
  if (classroom?.status !== 'ACTIVE' || (id && !assignments.some((a) => a.id === Number(id))))
    return <Missing />
  return <AssignmentForm key={classroom.id + ':' + (id || 'new')} />
}
function App() {
  const [u, user] = useState<User>(),
    [data, set] = useState<Data>(),
    [loading, load] = useState(true),
    [err, error] = useState('')
  const [dark, theme] = useState(localStorage.theme === 'dark'),
    [mini, collapse] = useState(false),
    [open, menu] = useState(false)
  const desktopToggle = useRef<HTMLButtonElement>(null)
  const [mobile, setMobile] = useState(innerWidth < 900)
  useEffect(() => {
    const query = matchMedia('(max-width: 899px)')
    function resize() {
      setMobile(query.matches)
      menu(false)
    }
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])
  const { pathname: path, state: routeState } = useLocation(),
    nav = useNavigate()
  const admin = u?.role === 'instructor',
    base = admin ? '/teacher' : ''
  const workspace =
    /^\/(assignments\/\d+\/)?problems\/\d+$/.test(path) || /^\/submissions\/\d+$/.test(path)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.theme = dark ? 'dark' : 'light'
  }, [dark])
  const request = useRef(0)
  async function refresh() {
    const ticket = ++request.current
    error('')
    try {
      const me = await api<User>('me')
      if (ticket !== request.current) return
      const next = me.status === 'ACTIVE' && !me.temporary ? await api<Data>('data') : undefined
      if (ticket !== request.current) return
      set(next && { ...next, received: performance.now() })
      user(me)
    } catch (e) {
      if (ticket !== request.current) return
      if (
        (e as Error & { status?: number }).status === 401 ||
        (e as Error).message.startsWith('Phiên')
      ) {
        user(undefined)
        set(undefined)
      } else error((e as Error).message)
    } finally {
      if (ticket === request.current) load(false)
    }
  }
  async function logout() {
    await api('auth/logout', {})
    request.current++
    user(undefined)
    set(undefined)
    nav('/login')
  }
  useEffect(() => {
    const expired = () => {
      request.current++
      load(false)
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
    ['classes', 'Lớp của tôi', School],
    ...(admin
      ? []
      : [
          ['classes/discover', 'Tìm lớp', Search] as const,
          ['classes/invitations', 'Lời mời', Mail] as const,
          ['classes/requests', 'Yêu cầu đã gửi', Send] as const,
        ]),
    ['problems', 'Ngân hàng đề', BookOpen],
    ...(admin ? [] : [['notifications', 'Thông báo', Bell] as const]),
    ['submissions', 'Bài nộp', History],
    ['leaderboard', 'Xếp hạng', Trophy],
  ] as const
  const label =
    path === '/profile' ? 'Hồ sơ cá nhân' : links.findLast(([k]) => path.startsWith(base + '/' + k))?.[1]
  const parts = path.slice(base.length + 1).split('/')
  const [section, item, tab, detail, edit] = parts
  const trail: [string, string][] = [[mobile && section === 'dashboard' ? 'Tổng quan' : admin ? 'Giảng viên' : 'Sinh viên', base + '/dashboard']]
  if (section === 'problems' && item) {
    trail.push(['Ngân hàng đề', base + '/problems' + catalogQuery(routeState?.catalogSearch)], [item === 'new' ? 'Tạo đề' : 'Sửa đề', path])
  } else if (section === 'classes' && item) {
    const classes = base + '/classes'
    trail.push(['Lớp của tôi', classes])
    if (/^\d+$/.test(item)) {
      const root = classes + '/' + item
      trail.push([data.classes?.find((c) => c.id === Number(item))?.name || 'Lớp #' + item, root])
      const names: Record<string, string> = {
        assignments: 'Bài thực hành', grades: 'Bảng điểm', members: 'Thành viên',
        notifications: 'Thông báo', settings: 'Cài đặt', leaderboard: 'Xếp hạng',
      }
      if (tab) trail.push([names[tab] || tab, root + '/' + tab])
      if (detail) trail.push([edit ? 'Sửa bài' : detail === 'new' ? 'Tạo bài' : 'Bài #' + detail, path])
    } else trail.push([item === 'new' ? 'Tạo lớp' : label || 'Lớp học', path])
  } else trail.push([label || 'Tổng quan', path])
  const renderLinks = (items: readonly (typeof links)[number][]) =>
    items.map(([k, name, Icon]) => (
      <NavLink key={k} end={k === 'classes'} title={name} to={base + '/' + k}>
        <Icon />
        <span>{name}</span>
        {k === 'classes/invitations' && !!data.invitationCount && <b>{data.invitationCount}</b>}
        {(k === 'classes/requests' || (admin && k === 'classes')) && !!data.requestCount && (
          <b>{data.requestCount}</b>
        )}
      </NavLink>
    ))
  const sidebar = (
    <aside {...(mobile ? {} : { id: 'sidebar' })}>
      {mobile && <Dialog.Title className="sr-only">Menu chính</Dialog.Title>}
      {mobile && <Dialog.Close>Đóng menu</Dialog.Close>}
      <Brand />
      <nav aria-label="Điều hướng chính" onClick={() => menu(false)}>
        {admin ? renderLinks(links) : (
          <>
            {renderLinks(links.filter(([k]) => k === 'dashboard' || k==='notifications'))}
            <div role="group" aria-label="Lớp học">
              <span className="navGroup">Lớp học</span>
              {renderLinks(links.filter(([k]) => k.startsWith('classes')))}
            </div>
            <div role="group" aria-label="Luyện tập">
              <span className="navGroup">Luyện tập</span>
              {renderLinks(links.filter(([k]) => k !== 'dashboard' && k!=='notifications' && !k.startsWith('classes')))}
            </div>
          </>
        )}
      </nav>
      <NavLink onClick={() => menu(false)} to="/profile" title="Hồ sơ cá nhân">
        <UserRound />
        <span>Hồ sơ cá nhân</span>
      </NavLink>
      <button onClick={logout} title="Đăng xuất">
        <LogOut />
        <span>Đăng xuất</span>
      </button>
    </aside>
  )
  return (
    <Context.Provider value={{ ...data, user: u, admin, base, dark, refresh, logout }}>
      <div className={workspace ? 'ide' : 'shell ' + (mini ? 'mini ' : '') + (open ? 'show' : '')}>
        {!workspace && (
          <>
            {!mobile && sidebar}
            <header>
              {mobile ? (
                <Dialog.Root open={open} onOpenChange={menu}>
                  <Dialog.Trigger aria-label="Mở menu">
                    <Menu />
                  </Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Overlay className="shade" />
                    <Dialog.Content
                      asChild
                      aria-describedby={undefined}
                      onCloseAutoFocus={(event) => {
                        if (desktopToggle.current) {
                          event.preventDefault()
                          desktopToggle.current.focus()
                        }
                      }}
                    >
                      {sidebar}
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
              ) : (
                <button
                  ref={desktopToggle}
                  aria-label={mini ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                  aria-expanded={!mini}
                  aria-controls="sidebar"
                  onClick={() => collapse(!mini)}
                >
                  <PanelLeft />
                </button>
              )}
              <nav className="crumb" aria-label="Đường dẫn">
                {trail.map(([name, to], i) => (
                  <span key={i}>
                    {i > 0 && <ChevronRight aria-hidden="true" />}
                    {i === trail.length - 1
                      ? <span title={name} aria-current="page">{name}</span>
                      : to === path ? <span>{name}</span> : <Link to={to} title={name}>{mobile && tab && to===base+'/classes/'+item ? data.classes?.find(c=>c.id===Number(item))?.code || name : name}</Link>}
                  </span>
                ))}
              </nav>
              <div className="grow" />
              <NotificationBell key={u.id} />
              {toggle}
              <Link aria-label={'Hồ sơ của ' + u.name} className="identity" to="/profile">
                <i>{u.name.trim().split(/\s+/).at(-1)?.[0] || '?'}</i>
                <div>
                  <span>{u.name} {u.code}</span>
                  <small>{admin ? 'Giảng viên' : 'Sinh viên'}</small>
                </div>
              </Link>
            </header>
          </>
        )}
        {err && (
          <div role="alert">
            {err} <button onClick={refresh}>Thử lại</button>
          </div>
        )}
        <main key={u.id + path}>
          <Suspense fallback={skeleton}>
            <Routes>
              {['/', '/login', '/register', '/account/status'].map((k) => (
                <Route key={k} path={k} element={<Navigate replace to={base + '/dashboard'} />} />
              ))}
              <Route path={base + '/dashboard'} element={<ClassesPage dashboard />} />
              <>
                <Route path={base + '/classes'} element={<ClassesPage />} />
                {admin ? (
                  <Route path="/teacher/classes/new" element={<ClassForm initial={null} />} />
                ) : (
                  (['discover', 'invitations', 'requests'] as const).map((view) => (
                    <Route
                      key={view}
                      path={'/classes/' + view}
                      element={<DiscoverClasses view={view} />}
                    />
                  ))
                )}
                <Route path={base + '/classes/:classId'} element={<ClassDetail />}>
                  <Route index element={<ClassOverview />} />
                  <Route path="assignments/:id?" element={<Assignments />} />
                  <Route path="grades/:id?" element={<Grades />} />
                  <Route path="notifications" element={<Notifications key={item} />} />
                  <Route path="leaderboard" element={<Rank />} />
                  {admin && (
                    <>
                      <Route path="members" element={<ClassMembers />} />
                      <Route path="settings" element={<ClassSettings />} />
                      <Route path="assignments/new" element={<ClassAssignmentForm />} />
                      <Route path="assignments/:id/edit" element={<ClassAssignmentForm />} />
                    </>
                  )}
                </Route>
              </>
              <Route path={base + '/problems'} element={<Problems />} />
              <Route path={base + '/assignments/:id?'} element={<LegacyAssignment />} />
              <Route path={base + '/notifications'} element={admin ? <Navigate to="/teacher/classes" replace /> : <Notifications />} />
              <Route path={base + '/submissions'} element={<HistoryPage />} />
              <Route path={base + '/grades/:id?'} element={<LegacyAssignment grades />} />
              <Route path={base + '/leaderboard'} element={<Rank />} />
              <Route path="/profile" element={<Profile />} />
              {['/problems/:pid', '/assignments/:aid/problems/:pid', '/submissions/:sid'].map(
                (k) => (
                  <Route key={k} path={k} element={<Workspace toggle={toggle} />} />
                ),
              )}
              {admin && (
                <>
                  <Route
                    path="/teacher/students"
                    element={<Navigate replace to="/teacher/classes" />}
                  />
                  <Route path="/teacher/problems/:id/edit" element={<OwnedProblemForm />} />
                  <Route path="/teacher/problems/new" element={<ProblemForm />} />
                  <Route path="/teacher/assignments/:id/edit" element={<LegacyAssignment edit />} />
                  <Route
                    path="/teacher/assignments/new"
                    element={<Navigate to="/teacher/classes" replace />}
                  />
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
  <>
    <RouterProvider router={createBrowserRouter([{ path: '*', element: <App /> }])} />
    <Dialogs />
  </>,
)
