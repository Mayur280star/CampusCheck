import React from 'react'
import { AdminLogin } from '../AdminLogin'
import { AdminRegister } from '../AdminRegister'
import { TeacherLogin } from '../TeacherLogin'
import { TeacherRegister } from '../TeacherRegister'

export function AuthAccessCard({ mode, role, onModeChange, onRoleChange, onAuthed }) {
  const isLogin = mode === 'login'

  return (
    <section className="authAccessCard">
      <div className="authCardHeader">
        <div className="logoMark">CC</div>
        <div>
          <h1>{isLogin ? 'Welcome Back' : 'Create Account'}</h1>
          <p>{isLogin ? 'Sign in to continue.' : 'Set up access for Campus Check.'}</p>
        </div>
      </div>

      <label className="field">
        <span className="fieldLabel">Role</span>
        <select className="input" value={role} onChange={(event) => onRoleChange(event.target.value)}>
          <option value="teacher">Teacher</option>
          <option value="admin">Admin</option>
        </select>
      </label>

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
          {isLogin ? 'Create Account' : 'Sign In'}
        </button>
      </div>
    </section>
  )
}
