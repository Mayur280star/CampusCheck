import React from 'react'
import { ArrowRight, Bell, Menu, Settings } from 'lucide-react'
import { Logo } from '../common/Logo'
import { ThemeToggle } from '../common/ThemeToggle'

export function PublicNavbar({ activePage, authed, onNavigate, onLogout, theme, onThemeToggle }) {
  function goToSection(sectionId) {
    onNavigate('landing')
    window.setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }

  return (
    <header className="publicNav">
      <button className="navLogoButton" onClick={() => onNavigate('landing')}>
        <Logo />
      </button>

      <nav className="publicNavLinks" aria-label="Public navigation">
        <button className={activePage === 'landing' ? 'navLinkActive' : ''} onClick={() => goToSection('features')}>Features</button>
        <button onClick={() => goToSection('about')}>About</button>
        <button onClick={() => goToSection('contact')}>Contact</button>
      </nav>

      <div className="publicNavActions">
        <ThemeToggle theme={theme} onToggle={onThemeToggle} />
        {authed ? (
          <>
            <button className="iconButton" title="Notifications"><Bell size={18} /></button>
            <button className="avatarButton" title="Profile">CC</button>
            <button className="btn btn-secondary" onClick={() => onNavigate('settings')}><Settings size={16} /> Settings</button>
            <button className="btn btn-ghost" onClick={onLogout}>Logout</button>
          </>
        ) : (
          <>
            <button className="btn btn-ghost" onClick={() => onNavigate('login')}>Sign In</button>
            <button className="btn btn-primary" onClick={() => onNavigate('register')}>
              Get Started <ArrowRight size={16} />
            </button>
          </>
        )}
        <button className="iconButton mobileMenuButton" title="Menu"><Menu size={18} /></button>
      </div>
    </header>
  )
}
