import React from 'react'
import { AdminLogin } from '../AdminLogin'
import { AdminRegister } from '../AdminRegister'
import { TeacherLogin } from '../TeacherLogin'
import { TeacherRegister } from '../TeacherRegister'

export function AuthAccessCard({ mode, role, onModeChange, onRoleChange, onAuthed }) {
  const isLogin = mode === 'login'
  const isTeacher = role === 'teacher'

  const title = isLogin ? (isTeacher ? 'Check in' : 'Welcome back') : 'Create account'
  const subtitle = isLogin
    ? isTeacher
      ? 'Scan your face to sign in — no password needed.'
      : 'Sign in to the admin console.'
    : isTeacher
      ? 'Register your face to start checking in.'
      : 'Set up an admin account for Campus Check.'

  return (
    <section className="authAccessCard">
      <div className="authCardHeader">
        <div className="logoMark">CC</div>
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </div>

      {/* One-tap role switch — faster than a dropdown for the quick check-in path. */}
      <div className="roleToggle" role="tablist" aria-label="Choose role">
        <button
          type="button"
          role="tab"
          aria-selected={isTeacher}
          className={`roleToggleBtn${isTeacher ? ' isActive' : ''}`}
          onClick={() => onRoleChange('teacher')}
        >
          Teacher
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isTeacher}
          className={`roleToggleBtn${!isTeacher ? ' isActive' : ''}`}
          onClick={() => onRoleChange('admin')}
        >
          Admin
        </button>
      </div>

      <div className="authFormSlot">
        {role === 'admin' ? (
          isLogin ? <AdminLogin onAuthed={onAuthed} /> : <AdminRegister onModeChange={onModeChange} />
        ) : isLogin ? (
          <TeacherLogin onAuthed={onAuthed} />
        ) : (
          <TeacherRegister onAuthed={onAuthed} />
        )}
      </div>

      <div className="authSwitchText">
        {isLogin ? "Don't have an account?" : 'Already have an account?'}
        <button onClick={() => onModeChange(isLogin ? 'register' : 'login')}>
          {isLogin ? 'Register here' : 'Sign in'}
        </button>
      </div>
    </section>
  )
}
