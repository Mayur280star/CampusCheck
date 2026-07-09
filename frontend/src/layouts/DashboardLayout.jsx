import React, { useState } from 'react'
import {
  BarChart3,
  Bell,
  Camera,
  ChevronLeft,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  User,
  Users,
} from 'lucide-react'
import { Logo } from '../components/common/Logo'

const teacherItems = [
  { key: 'dashboard', label: 'Dashboard', icon: Home },
  { key: 'attendance', label: 'Mark Attendance', icon: Camera },
  { key: 'reports', label: 'Attendance History', icon: ClipboardList },
  { key: 'profile', label: 'Profile', icon: User },
  { key: 'settings', label: 'Settings', icon: Settings },
]

const adminItems = [
  { key: 'dashboard', label: 'Dashboard', icon: Home },
  { key: 'teachers', label: 'Teachers', icon: Users },
  { key: 'records', label: 'Attendance Records', icon: ClipboardList },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
]

export function DashboardLayout({ children, role, activePage, onNavigate, onLogout, theme, onThemeToggle }) {
  const [collapsed, setCollapsed] = useState(false)
  const items = role === 'admin' ? adminItems : teacherItems

  return (
    <div className={collapsed ? 'dashboardLayout sidebarCollapsed' : 'dashboardLayout'}>
      <aside className="sidebar">
        <div className="sidebarTop">
          <Logo compact={collapsed} />
          <button className="iconButton" onClick={() => setCollapsed((value) => !value)} title="Toggle sidebar">
            {collapsed ? <Menu size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav className="sidebarNav" aria-label="Dashboard navigation">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.key}
                className={activePage === item.key ? 'sidebarItem sidebarItemActive' : 'sidebarItem'}
                onClick={() => onNavigate(item.key)}
                title={item.label}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <button className="sidebarItem sidebarLogout" onClick={onLogout}>
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </aside>

      <section className="dashboardShell">
        <header className="dashboardTopbar">
          <div>
            <div className="eyebrow">{role === 'admin' ? 'Admin console' : 'Teacher workspace'}</div>
            <h1>{role === 'admin' ? 'Campus operations' : 'Attendance workspace'}</h1>
          </div>
          <div className="topbarActions">
            <button className="iconButton" title="Notifications">
              <Bell size={18} />
            </button>
            <button className="iconButton" onClick={onThemeToggle} title="Toggle theme">
              {theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button className="avatarButton" title="Profile">CC</button>
          </div>
        </header>
        <main className="dashboardContent">{children}</main>
      </section>
    </div>
  )
}
