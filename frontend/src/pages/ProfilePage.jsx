import React from 'react'

export function ProfilePage() {
  return (
    <div className="pageStack">
      <section className="profileHeader card">
        <div className="profileAvatar">CC</div>
        <div><div className="sectionLabel">Profile</div><div className="hint">Manage personal information and recognition settings.</div></div>
      </section>
      <section className="settingsGrid">
        <div className="card"><div className="sectionLabel">Personal information</div><input className="input" placeholder="Full name" /><input className="input" placeholder="Email" /></div>
        <div className="card"><div className="sectionLabel">Attendance statistics</div><div className="statsStrip compact"><div><strong>-</strong><span>Present</span></div><div><strong>-</strong><span>Late</span></div></div></div>
        <div className="card"><div className="sectionLabel">Recognition settings</div><div className="hint">Face recognition preferences and calibration.</div></div>
        <div className="card"><div className="sectionLabel">Password change</div><input className="input" placeholder="New password" type="password" /><button className="btn btn-primary">Save Changes</button></div>
      </section>
    </div>
  )
}
