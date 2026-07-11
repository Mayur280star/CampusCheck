import React from 'react'
import { PublicFooter } from '../components/layout/PublicFooter'
import { PublicNavbar } from '../components/layout/PublicNavbar'

export function MainLayout({ children, activePage, authed, onNavigate, onLogout, theme, onThemeToggle }) {
  return (
    <div className="appRoot">
      <PublicNavbar activePage={activePage} authed={authed} onNavigate={onNavigate} onLogout={onLogout} theme={theme} onThemeToggle={onThemeToggle} />
      <main>{children}</main>
      <PublicFooter onNavigate={onNavigate} />
    </div>
  )
}
