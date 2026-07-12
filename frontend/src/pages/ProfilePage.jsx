import React, { useEffect, useState } from 'react'
import { CalendarDays, CheckCircle2, Clock, Pencil, ScanFace, Timer } from 'lucide-react'
import { api } from '../apiClient'
import { StatCard } from '../components/common/StatCard'

function ymd(date) {
  return date.toISOString().slice(0, 10)
}

function hrs(v) {
  return Number(v || 0).toFixed(2)
}

function initials(name) {
  if (!name) return 'CC'
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || 'CC'
}

const EMPTY_FORM = { name: '', email: '', phone: '', department: '', subject: '' }

export function ProfilePage({ workerId }) {
  const [profile, setProfile] = useState(null)
  const [today, setToday] = useState(null)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)

  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!workerId) return
      setLoading(true)
      const end = ymd(new Date())
      const startD = new Date()
      startD.setDate(startD.getDate() - 30)
      const start = ymd(startD)
      try {
        const [p, st, hist] = await Promise.all([
          api.workerProfile(workerId).catch(() => null),
          api.workerTodayStatus(workerId).catch(() => null),
          api.workerHistory(workerId, start, end).catch(() => null),
        ])
        if (cancelled) return
        if (p?.ok) setProfile(p.profile)
        if (st?.ok) setToday(st.status)
        if (hist?.ok) setSummary(hist.summary)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [workerId])

  function startEdit() {
    setForm({
      name: profile?.name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      department: profile?.department || '',
      subject: profile?.subject || '',
    })
    setMessage(null)
    setEditing(true)
  }

  function cancelEdit() {
    setEditing(false)
    setMessage(null)
  }

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSave() {
    if (!form.name.trim()) {
      setMessage({ type: 'danger', text: 'Full name is required.' })
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      const res = await api.updateWorkerProfile({ worker_id: workerId, ...form })
      if (res?.ok) {
        setProfile(res.profile)
        setEditing(false)
        setMessage({ type: 'success', text: 'Profile updated.' })
      } else {
        setMessage({ type: 'danger', text: res?.error || 'Could not save profile.' })
      }
    } catch (e) {
      setMessage({ type: 'danger', text: e.message })
    } finally {
      setSaving(false)
    }
  }

  const name = profile?.name || '—'
  const checkedIn = !!today?.checked_in

  const infoRow = (label, value) => (
    <div>
      <span>{label}</span>
      <strong>{value ? value : <span className="notSet">Not set</span>}</strong>
    </div>
  )

  return (
    <div className="pageStack">
      <section className="profileHeader card">
        <div className="profileAvatar">{initials(profile?.name)}</div>
        <div className="profileHeaderMain">
          <div className="sectionLabel">{name}</div>
          <div className="hint">{profile?.department || 'Teacher'} · CampusCheck attendance</div>
          <div className="profileChips">
            <span className="pill pillNeutral">
              <ScanFace size={14} /> Face login
            </span>
            <span className={`heroBadge ${checkedIn ? 'badgeLive' : ''}`}>
              <span className={`liveDot ${checkedIn ? 'liveDotOn' : ''}`} />
              {checkedIn ? 'Checked in' : 'Not checked in'}
            </span>
          </div>
        </div>
        {!editing && (
          <button className="btn btnSecondary profileEditBtn" onClick={startEdit} disabled={loading}>
            <Pencil size={15} /> Edit profile
          </button>
        )}
      </section>

      <div className="statsGrid">
        <StatCard icon={Clock} label="Total Hours" value={loading ? '…' : hrs(summary?.total_hours)} caption="Last 30 days" />
        <StatCard icon={CalendarDays} label="Days Present" value={loading ? '…' : (summary?.days_present ?? '—')} caption="Last 30 days" />
        <StatCard icon={CheckCircle2} label="Sessions" value={loading ? '…' : (summary?.sessions ?? '—')} caption="Last 30 days" />
        <StatCard icon={Timer} label="Overtime" value={loading ? '…' : hrs(summary?.overtime_hours)} caption="Hours over 8/session" />
      </div>

      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Personal information</div>
            <div className="hint">Your contact details and teaching assignment.</div>
          </div>
        </div>

        {message && <div className={`statusMessage status-${message.type}`}>{message.text}</div>}

        {editing ? (
          <>
            <div className="profileForm">
              <label className="field">
                <span className="fieldLabel">Full name</span>
                <input className="input" value={form.name} onChange={(e) => setField('name', e.target.value)} placeholder="e.g. Ananya Sharma" />
              </label>
              <label className="field">
                <span className="fieldLabel">Email</span>
                <input className="input" type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} placeholder="name@school.edu" />
              </label>
              <label className="field">
                <span className="fieldLabel">Phone</span>
                <input className="input" type="tel" value={form.phone} onChange={(e) => setField('phone', e.target.value)} placeholder="+91 98765 43210" />
              </label>
              <label className="field">
                <span className="fieldLabel">Department</span>
                <input className="input" value={form.department} onChange={(e) => setField('department', e.target.value)} placeholder="e.g. Science" />
              </label>
              <label className="field">
                <span className="fieldLabel">Class / Subject</span>
                <input className="input" value={form.subject} onChange={(e) => setField('subject', e.target.value)} placeholder="e.g. Grade 8 Physics" />
              </label>
            </div>
            <div className="formActions">
              <button className="btn btnSecondary" onClick={cancelEdit} disabled={saving}>
                Cancel
              </button>
              <button className="btn btnPrimary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </>
        ) : (
          <div className="infoList">
            {infoRow('Full name', profile?.name)}
            {infoRow('Email', profile?.email)}
            {infoRow('Phone', profile?.phone)}
            {infoRow('Department', profile?.department)}
            {infoRow('Class / Subject', profile?.subject)}
            <div>
              <span>Teacher ID</span>
              <strong className="mono">{workerId || '—'}</strong>
            </div>
            <div>
              <span>Login method</span>
              <strong>
                <ScanFace size={14} /> Face recognition
              </strong>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="sectionLabel">Today</div>
        <div className="infoList">
          <div>
            <span>Status</span>
            <strong>{checkedIn ? 'Checked in' : 'Not checked in'}</strong>
          </div>
          <div>
            <span>Since</span>
            <strong>{checkedIn ? today?.since : '—'}</strong>
          </div>
          <div>
            <span>Sessions today</span>
            <strong>{checkedIn ? 'In progress' : (today?.sessions_today ?? 0)}</strong>
          </div>
          <div>
            <span>Hours today</span>
            <strong>{checkedIn ? '—' : hrs(today?.hours_today)}</strong>
          </div>
        </div>
      </section>
    </div>
  )
}
