import React from 'react'
import { ArrowUp, BriefcaseBusiness, GitBranch, Mail } from 'lucide-react'
import { Logo } from '../common/Logo'

export function PublicFooter({ onNavigate }) {
  return (
    <footer className="publicFooter">
      <div className="footerIntro">
        <Logo />
        <p>AI-powered teacher attendance management for schools, colleges, and campus teams.</p>
      </div>

      <div className="footerColumn">
        <strong>Quick Links</strong>
        <button onClick={() => onNavigate('landing')}>Features</button>
        <button onClick={() => onNavigate('landing')}>About</button>
        <button onClick={() => onNavigate('login')}>Sign In</button>
      </div>

      <div className="footerColumn">
        <strong>Features</strong>
        <button>Face Recognition</button>
        <button>Admin Dashboard</button>
        <button>Attendance Reports</button>
      </div>

      <div className="footerColumn">
        <strong>Support</strong>
        <button>Contact</button>
        <button>Privacy Policy</button>
        <button>Terms</button>
      </div>

      <div className="footerContact">
        <strong>Contact</strong>
        <a href="mailto:support@campuscheck.local"><Mail size={16} /> support@campuscheck.local</a>
        <div className="socialLinks">
          <a href="https://github.com" aria-label="GitHub"><GitBranch size={18} /></a>
          <a href="https://linkedin.com" aria-label="LinkedIn"><BriefcaseBusiness size={18} /></a>
        </div>
        <button className="backToTop" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <ArrowUp size={16} /> Back to top
        </button>
      </div>

      <div className="footerCopyright">2026 Campus Check. All rights reserved.</div>
    </footer>
  )
}
