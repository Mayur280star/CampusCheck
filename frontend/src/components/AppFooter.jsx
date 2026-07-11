import React from 'react'

export function AppFooter() {
  return (
    <footer className="footer">
      <div>
        <div className="footerBrand">CampusCheck</div>
        <div className="muted">Professional attendance workflows for modern campuses.</div>
      </div>
      <div className="footerLinks">
        <a href="#attendance">Attendance</a>
        <a href="#security">Security</a>
        <a href="#reports">Reports</a>
      </div>
      <div className="muted">2026 CampusCheck</div>
    </footer>
  )
}
