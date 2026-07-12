import React, { useState } from 'react'
import { Eye, EyeOff, Lock, User } from 'lucide-react'
import { api } from '../apiClient'
import { StatusMessage } from './StatusMessage'

export function AdminLogin({ onAuthed }) {
  const [adminUsername, setAdminUsername] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  async function handleAdminLogin() {
    setError('')
    if (!adminUsername.trim() || !adminPassword.trim()) {
      setError('Enter username and password.')
      return
    }

    setBusy(true)
    try {
      const res = await api.adminLogin(adminUsername.trim(), adminPassword)
      onAuthed({ userId: 'admin', admin: res?.admin || null })
    } catch (e) {
      setError(e?.message || 'Admin login failed')
    } finally {
      setBusy(false)
    }
  }

  const isLockout = /too many failed|locked/i.test(error)

  return (
    <div>
      <div className="sectionLabel">Admin login</div>
      <StatusMessage tone={isLockout ? 'warning' : 'danger'}>{error}</StatusMessage>

      <div className="formGrid">
        <label className="field">
          <span className="fieldLabel">Username</span>
          <span className="inputWrap">
            <User size={17} />
            <input className="input inputWithIcon" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="admin" disabled={busy} />
          </span>
        </label>

        <label className="field">
          <span className="fieldLabel">Password</span>
          <span className="inputWrap">
            <Lock size={17} />
            <input className="input inputWithIcon inputWithAction" type={showPassword ? 'text' : 'password'} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Enter password" disabled={busy} />
            <button className="inputAction" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
      </div>

      <div className="formActions">
        <button className="btn btnPrimary" onClick={handleAdminLogin} disabled={busy}>
          {busy ? 'Logging in...' : 'Login'}
        </button>
      </div>
      <button className="forgotPassword" type="button">Forgot Password?</button>
    </div>
  )
}
