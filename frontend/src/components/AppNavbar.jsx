import React from 'react'

export function AppNavbar({ authed, role, onLogout }) {
  return (
    <header className="navbar">
      <a className="brand" href="#top" aria-label="CampusCheck home">
        <span className="brandMark">CC</span>
        <span>
          <span className="brandName">CampusCheck</span>
          <span className="brandSubtitle">AI attendance management</span>
        </span>
      </a>

      <nav className="navLinks" aria-label="Primary navigation">
        <a href="#attendance">Attendance</a>
        <a href="#security">Security</a>
        <a href="#reports">Reports</a>
      </nav>

      <div className="navActions">
        <span className="chip chipRole">{authed ? (role === 'admin' ? 'Admin' : 'Teacher') : 'Secure sign-in'}</span>
        {authed && (
          <button className="btn btnSecondary btnSmall" onClick={onLogout}>
            Logout
          </button>
        )}
      </div>
    </header>
  )
}
