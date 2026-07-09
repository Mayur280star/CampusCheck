import React, { useEffect, useState } from 'react'
import { AdminLogin } from './AdminLogin'
import { AdminRegister } from './AdminRegister'
import { TeacherLogin } from './TeacherLogin'
import { TeacherRegister } from './TeacherRegister'

export function AuthTabs({ role, onRoleChange, onAuthed }) {
  const [mode, setMode] = useState(() => (role === 'admin' ? 'adminLogin' : 'teacherLogin'))

  useEffect(() => {
    if (role === 'admin') {
      setMode((current) => (current.startsWith('admin') ? current : 'adminLogin'))
    } else {
      setMode((current) => (current.startsWith('teacher') ? current : 'teacherLogin'))
    }
  }, [role])

  const isAdmin = role === 'admin'
  const isRegister = mode.endsWith('Register')

  function renderMode() {
    if (isAdmin) {
      return mode === 'adminRegister' ? <AdminRegister onAuthed={onAuthed} /> : <AdminLogin onAuthed={onAuthed} />
    }

    return mode === 'teacherRegister' ? <TeacherRegister onAuthed={onAuthed} /> : <TeacherLogin onAuthed={onAuthed} />
  }

  return (
    <div className="authLayout" id="attendance">
      <section className="authIntro">
        <div className="eyebrow">Campus workforce platform</div>
        <h1>Attendance that feels fast, secure, and organized.</h1>
        <p>
          Sign in with face recognition, manage teacher attendance, and keep campus records ready for review.
        </p>

        <div className="featureList" id="security">
          <div>
            <strong>Face based access</strong>
            <span>Camera capture for teacher sign-in and registration.</span>
          </div>
          <div>
            <strong>Admin oversight</strong>
            <span>Dedicated workspace for records, workers, and settings.</span>
          </div>
          <div id="reports">
            <strong>Clean reporting</strong>
            <span>Attendance data prepared for summaries and exports.</span>
          </div>
        </div>
      </section>

      <section className="authPanel" aria-label="Authentication">
        <div className="panelHeader">
          <div>
            <div className="sectionLabel">Account access</div>
            <div className="hint">Choose your role and continue securely.</div>
          </div>
          <span className="chip">{isAdmin ? 'Admin' : 'Teacher'}</span>
        </div>

        <div className="segmentedControl" role="tablist" aria-label="Choose role">
          <button
            className={role === 'worker' ? 'segment segmentActive' : 'segment'}
            onClick={() => {
              onRoleChange('worker')
              setMode('teacherLogin')
            }}
          >
            Teacher
          </button>
          <button
            className={role === 'admin' ? 'segment segmentActive' : 'segment'}
            onClick={() => {
              onRoleChange('admin')
              setMode('adminLogin')
            }}
          >
            Admin
          </button>
        </div>

        <div className="modeSwitch" aria-label="Choose access mode">
          <button
            className={!isRegister ? 'modeButton modeButtonActive' : 'modeButton'}
            onClick={() => setMode(isAdmin ? 'adminLogin' : 'teacherLogin')}
          >
            Login
          </button>
          <button
            className={isRegister ? 'modeButton modeButtonActive' : 'modeButton'}
            onClick={() => setMode(isAdmin ? 'adminRegister' : 'teacherRegister')}
          >
            Register
          </button>
        </div>

        <div className="authCard">{renderMode()}</div>
      </section>
    </div>
  )
}
