import React, { useEffect, useState } from 'react'
import { AuthLayout } from './layouts/AuthLayout'
import { DashboardLayout } from './layouts/DashboardLayout'
import { MainLayout } from './layouts/MainLayout'
import { AdminDashboardPage } from './pages/AdminDashboardPage'
import { AdminRecordsPage } from './pages/AdminRecordsPage'
import { AdminTeachersPage } from './pages/AdminTeachersPage'
import { AttendanceHistoryPage } from './pages/AttendanceHistoryPage'
import { AttendanceTodayPage } from './pages/AttendanceTodayPage'
import { MessagesPage } from './pages/MessagesPage'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProfilePage } from './pages/ProfilePage'
import { RegisterPage } from './pages/RegisterPage'
import { ReportsPage } from './pages/ReportsPage'
import { SettingsPage } from './pages/SettingsPage'
import { TeacherDashboardPage } from './pages/TeacherDashboardPage'

function loadAuth() {
  try {
    return JSON.parse(localStorage.getItem('campus-check-auth') || 'null')
  } catch {
    return null
  }
}

export default function App() {
  const savedAuth = loadAuth()
  const [role, setRole] = useState(savedAuth?.role || 'teacher')
  const [authed, setAuthed] = useState(!!savedAuth?.authed)
  const [userId, setUserId] = useState(savedAuth?.userId || '')
  const [page, setPage] = useState(savedAuth?.authed ? 'dashboard' : 'landing')
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('campus-check-theme') || 'light'
    } catch {
      return 'light'
    }
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('campus-check-theme', theme)
    } catch {
      // Theme persistence is optional when localStorage is unavailable.
    }
  }, [theme])

  // Persist the session so a page refresh keeps the user logged in.
  useEffect(() => {
    try {
      if (authed) {
        localStorage.setItem('campus-check-auth', JSON.stringify({ authed: true, role, userId }))
      } else {
        localStorage.removeItem('campus-check-auth')
      }
    } catch {
      // Session persistence is best-effort.
    }
  }, [authed, role, userId])

  function handleNavigate(nextPage) {
    setPage(nextPage)
  }

  function handleAuthed(payload) {
    const nextId = payload?.userId || ''
    setUserId(nextId)
    setAuthed(true)
    setPage('dashboard')
  }

  function handleLogout() {
    setAuthed(false)
    setUserId('')
    setPage('landing')
  }

  function toggleTheme() {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
  }

  function renderPublicPage() {
    if (page === 'login') {
      return (
        <MainLayout activePage={page} authed={authed} onNavigate={handleNavigate} onLogout={handleLogout} theme={theme} onThemeToggle={toggleTheme}>
          <AuthLayout>
          <LoginPage
            role={role}
            onRoleChange={setRole}
            onAuthed={handleAuthed}
            onModeChange={(mode) => handleNavigate(mode)}
          />
          </AuthLayout>
        </MainLayout>
      )
    }

    if (page === 'register') {
      return (
        <MainLayout activePage={page} authed={authed} onNavigate={handleNavigate} onLogout={handleLogout} theme={theme} onThemeToggle={toggleTheme}>
          <AuthLayout>
          <RegisterPage
            role={role}
            onRoleChange={setRole}
            onAuthed={handleAuthed}
            onModeChange={(mode) => handleNavigate(mode)}
          />
          </AuthLayout>
        </MainLayout>
      )
    }

    return (
      <MainLayout activePage={page} authed={authed} onNavigate={handleNavigate} onLogout={handleLogout} theme={theme} onThemeToggle={toggleTheme}>
        {page === 'landing' ? <LandingPage onNavigate={handleNavigate} /> : <NotFoundPage onNavigate={handleNavigate} />}
      </MainLayout>
    )
  }

  function renderDashboardPage() {
    if (role === 'admin') {
      if (page === 'today') return <AttendanceTodayPage />
      if (page === 'teachers') return <AdminTeachersPage />
      if (page === 'records') return <AdminRecordsPage />
      if (page === 'reports') return <ReportsPage />
      if (page === 'settings') return <SettingsPage />
      return <AdminDashboardPage />
    }

    // Settings (geofence map + app config) is admin-only — teachers never reach it.
    if (page === 'messages') return <MessagesPage workerId={userId} />
    if (page === 'reports') return <AttendanceHistoryPage workerId={userId} />
    if (page === 'profile') return <ProfilePage workerId={userId} />
    return <TeacherDashboardPage workerId={userId} />
  }

  if (!authed) return renderPublicPage()

  return (
    <DashboardLayout role={role} userId={userId} activePage={page} onNavigate={setPage} onLogout={handleLogout} theme={theme} onThemeToggle={toggleTheme}>
      {renderDashboardPage()}
    </DashboardLayout>
  )
}
