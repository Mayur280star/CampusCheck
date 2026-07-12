import React, { useEffect, useState } from 'react'

import { AdminLeafletAreasMap } from '../components/common/AdminLeafletAreasMap'
import { api } from '../apiClient'

// Backend stores the cutoff as "HH:MM:SS"; the <input type="time"> wants "HH:MM".
function toTimeInput(value) {
  if (!value) return '08:00'
  return value.slice(0, 5)
}

function LateCutoffSetting() {
  const [time, setTime] = useState('08:00')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await api.appSettings()
        if (!cancelled && res?.ok) setTime(toTimeInput(res.settings?.expected_start_time))
      } catch {
        // Falls back to the 08:00 default.
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleSave() {
    setSaving(true)
    setMessage(null)
    try {
      const res = await api.updateAppSettings(`${time}:00`)
      if (res?.ok) setMessage({ type: 'success', text: 'Cutoff time updated.' })
      else setMessage({ type: 'danger', text: res?.error || 'Failed to update cutoff.' })
    } catch (e) {
      setMessage({ type: 'danger', text: e.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card">
      <div className="cardHeader">
        <div>
          <div className="sectionLabel">Late check-in cutoff</div>
          <div className="hint">
            Teachers who check in after this time are counted as “Late” on the Overview page.
          </div>
        </div>
      </div>

      {message && <div className={`statusMessage status-${message.type}`}>{message.text}</div>}

      <div className="cutoffRow">
        <label className="field cutoffField">
          <span className="fieldLabel">Expected start time</span>
          <input
            className="input"
            type="time"
            value={time}
            disabled={loading}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <button className="btn btnPrimary" onClick={handleSave} disabled={loading || saving}>
          {saving ? 'Saving…' : 'Save cutoff'}
        </button>
      </div>
    </section>
  )
}

export function SettingsPage() {
  return (
    <div className="sectionStack">
      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Attendance areas</div>
            <div className="hint">Draw geofences over your campus buildings. Check-in is verified against these.</div>
          </div>
        </div>
        <div style={{ paddingTop: 12 }}>
          <AdminLeafletAreasMap />
        </div>
      </section>

      <LateCutoffSetting />
    </div>
  )
}
