import React, { useEffect, useState } from 'react'
import {
  BarChart3,
  Bell,
  CalendarCheck,
  ChevronLeft,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react'
import { Logo } from '../components/common/Logo'
import { api } from '../apiClient'

const teacherItems = [
  { key: 'dashboard', label: 'Mark Attendance', icon: Home },
  { key: 'messages', label: 'Messages', icon: MessageSquare },
  { key: 'reports', label: 'Attendance History', icon: ClipboardList },
  { key: 'profile', label: 'Profile', icon: User },
]

const adminItems = [
  { key: 'dashboard', label: 'Dashboard', icon: Home },
  { key: 'today', label: "Today's Attendance", icon: CalendarCheck },
  { key: 'teachers', label: 'Teachers', icon: Users },
  { key: 'records', label: 'Attendance Records', icon: ClipboardList },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
]

function initials(name) {
  if (!name) return 'CC'
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || 'CC'
}

function NotificationsMenu({ notes }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="menuWrap">
      <button className="iconButton" title="Notifications" onClick={() => setOpen((v) => !v)}>
        <Bell size={18} />
        {notes.length > 0 && <span className="notifBadge">{notes.length}</span>}
      </button>
      {open && (
        <>
          <div className="menuOverlay" onClick={() => setOpen(false)} />
          <div className="menuPanel">
            <div className="menuHeading">Notifications</div>
            {notes.length === 0 ? (
              <div className="menuEmpty">You&apos;re all caught up.</div>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="notifRow">
                  <span className={`notifDot notifDot-${n.tone}`} />
                  <span>{n.title}</span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}

function UserMenu({ name, role, onNavigate, onLogout }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="menuWrap">
      <button className="avatarButton" title={name} onClick={() => setOpen((v) => !v)}>
        {initials(name)}
      </button>
      {open && (
        <>
          <div className="menuOverlay" onClick={() => setOpen(false)} />
          <div className="menuPanel">
            <div className="menuUser">
              <div className="menuUserAvatar">{initials(name)}</div>
              <div>
                <div className="menuUserName">{name}</div>
                <div className="menuUserRole">{role === 'admin' ? 'Administrator' : 'Teacher'}</div>
              </div>
            </div>
            {role !== 'admin' && (
              <button
                className="menuItem"
                onClick={() => {
                  setOpen(false)
                  onNavigate('profile')
                }}
              >
                <User size={16} /> View profile
              </button>
            )}
            <button className="menuItem menuItemDanger" onClick={onLogout}>
              <LogOut size={16} /> Logout
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export function DashboardLayout({ children, role, userId, activePage, onNavigate, onLogout, theme, onThemeToggle }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userName, setUserName] = useState(role === 'admin' ? 'Admin' : 'Teacher')
  const [notes, setNotes] = useState([])
  const [msgUnread, setMsgUnread] = useState(0)
  const items = role === 'admin' ? adminItems : teacherItems

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (role === 'admin') {
        setUserName('Admin')
        try {
          const [s, ev, pend] = await Promise.all([
            api.openSessions(),
            api.auditEvents(12).catch(() => null),
            api.pendingTeachers().catch(() => null),
          ])
          if (cancelled) return
          const sessions = s?.sessions || []
          const n = []

          // Teachers awaiting approval — surfaced first so the admin acts on them.
          const pendingCount = (pend?.pending || []).length
          if (pendingCount > 0) {
            n.push({ id: 'pending', tone: 'warning', title: `${pendingCount} teacher(s) awaiting approval` })
          }

          // New members / sign-ins — so the admin sees who registered or logged in.
          ;(ev?.events || []).forEach((e) => {
            const who = e.worker_name || 'A teacher'
            const when = e.created_at_ist ? ` · ${e.created_at_ist}` : ''
            if (e.type === 'signup') {
              n.push({ id: `ev-${e.id}`, tone: 'success', title: `New teacher registered: ${who}${when}` })
            } else if (e.type === 'login') {
              n.push({ id: `ev-${e.id}`, tone: 'info', title: `${who} signed in${when}` })
            }
          })

          if (sessions.length) {
            n.push({ id: 'open', tone: 'info', title: `${sessions.length} teacher(s) checked in right now` })
          }
          sessions
            .filter((x) => (x.hours_open || 0) > 16)
            .forEach((x) =>
              n.push({ id: `stale-${x.id}`, tone: 'warning', title: `${x.worker_name}: session open ${x.hours_open}h — may need force check-out` }),
            )
          setNotes(n)
        } catch {
          /* notifications are best-effort */
        }
      } else if (userId) {
        try {
          const [me, st] = await Promise.all([
            api.workerMe(userId).catch(() => null),
            api.workerTodayStatus(userId).catch(() => null),
          ])
          if (cancelled) return
          if (me?.ok) setUserName(me.worker?.name || 'Teacher')
          const status = st?.status
          const n = []
          if (status?.checked_in) {
            n.push({ id: 'in', tone: 'success', title: `You're checked in since ${status.since}` })
          } else if (status?.sessions_today > 0) {
            n.push({ id: 'done', tone: 'info', title: `You've logged ${status.hours_today} h today` })
          } else {
            n.push({ id: 'todo', tone: 'warning', title: "You haven't checked in yet today" })
          }

          const unread = await api.workerUnreadCount(userId).catch(() => null)
          const count = unread?.unread || 0
          setMsgUnread(count)
          if (count > 0) {
            n.unshift({ id: 'msg', tone: 'warning', title: `Your admin messaged you — ${count} unread` })
          }
          setNotes(n)
        } catch {
          /* best-effort */
        }
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [role, userId])

  return (
    <div className={collapsed ? 'dashboardLayout sidebarCollapsed' : 'dashboardLayout'}>
      {mobileOpen && <div className="sidebarBackdrop" onClick={() => setMobileOpen(false)} />}
      <aside className={mobileOpen ? 'sidebar sidebarMobileOpen' : 'sidebar'}>
        <div className="sidebarTop">
          <Logo compact={collapsed} />
          <button
            className="iconButton sidebarCollapseBtn"
            onClick={() => setCollapsed((value) => !value)}
            title="Toggle sidebar"
          >
            {collapsed ? <Menu size={18} /> : <ChevronLeft size={18} />}
          </button>
          <button className="iconButton mobileNavClose" onClick={() => setMobileOpen(false)} title="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="sidebarNav" aria-label="Dashboard navigation">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.key}
                className={activePage === item.key ? 'sidebarItem sidebarItemActive' : 'sidebarItem'}
                onClick={() => {
                  onNavigate(item.key)
                  setMobileOpen(false)
                }}
                title={item.label}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.key === 'messages' && msgUnread > 0 && <span className="navItemBadge">{msgUnread}</span>}
              </button>
            )
          })}
        </nav>

        <button
          className="sidebarItem sidebarLogout"
          onClick={() => {
            setMobileOpen(false)
            onLogout()
          }}
        >
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </aside>

      <section className="dashboardShell">
        <header className="dashboardTopbar">
          <div className="topbarLeft">
            <button
              className="iconButton mobileNavToggle"
              onClick={() => {
                setCollapsed(false)
                setMobileOpen(true)
              }}
              title="Open menu"
            >
              <Menu size={18} />
            </button>
            <div>
              <div className="eyebrow">{role === 'admin' ? 'Admin console' : 'Teacher workspace'}</div>
              <h1>{role === 'admin' ? 'Campus operations' : 'Attendance workspace'}</h1>
            </div>
          </div>
          <div className="topbarActions">
            <NotificationsMenu notes={notes} />
            <button className="iconButton" onClick={onThemeToggle} title="Toggle theme">
              {theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <UserMenu name={userName} role={role} onNavigate={onNavigate} onLogout={onLogout} />
          </div>
        </header>
        <main className="dashboardContent">{children}</main>
      </section>
    </div>
  )
}
