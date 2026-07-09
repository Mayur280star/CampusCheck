import React from 'react'
import { AppFooter } from './AppFooter'
import { AppNavbar } from './AppNavbar'

export function DashboardShell({ children, authed, role, onLogout }) {
  return (
    <div className="appRoot" id="top">
      <AppNavbar authed={authed} role={role} onLogout={onLogout} />
      <main className="container">{children}</main>
      <AppFooter />
    </div>
  )
}
