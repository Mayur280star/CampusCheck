import React, { useState } from 'react'
import { Eye, EyeOff, Lock, User } from 'lucide-react'
import { api } from '../apiClient'
import { StatusMessage } from './StatusMessage'

export function AdminRegister({ onModeChange }) {
  const [adminUsername, setAdminUsername] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminFullName, setAdminFullName] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  async function handleAdminRegister() {
    setError('')
    if (!adminUsername.trim() || !adminPassword.trim() || !adminFullName.trim()) {
      setError('Fill all admin registration fields.')
      return
    }

    setBusy(true)
    try {
      const res = await api.adminRegister(adminUsername.trim(), adminPassword, adminFullName.trim())
      if (res && res.ok === false) {
        setError(res.error || 'Admin registration failed')
        return
      }
      setDone(true)
      setError('Admin registered successfully. Taking you to login…')
      setTimeout(() => onModeChange?.('login'), 1200)
    } catch (e) {
      setError(e?.message || 'Admin registration failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="sectionLabel">Register new admin</div>
      <StatusMessage tone={error.includes('successfully') ? 'success' : 'danger'}>{error}</StatusMessage>

      <div className="formGrid">
        <label className="field">
          <span className="fieldLabel">Full name</span>
          <span className="inputWrap">
            <User size={17} />
            <input className="input inputWithIcon" value={adminFullName} onChange={(e) => setAdminFullName(e.target.value)} placeholder="Full name" disabled={busy} />
          </span>
        </label>

        <label className="field">
          <span className="fieldLabel">Username</span>
          <span className="inputWrap">
            <User size={17} />
            <input className="input inputWithIcon" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="username" disabled={busy} />
          </span>
        </label>

        <label className="field">
          <span className="fieldLabel">Password</span>
          <span className="inputWrap">
            <Lock size={17} />
            <input className="input inputWithIcon inputWithAction" type={showPassword ? 'text' : 'password'} value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Create password" disabled={busy} />
            <button className="inputAction" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
      </div>

      <div className="formActions">
        <button className="btn btnPrimary" onClick={handleAdminRegister} disabled={busy || done}>
          {busy ? 'Registering...' : done ? 'Registered ✓' : 'Register Admin'}
        </button>
      </div>
    </div>
  )
}
