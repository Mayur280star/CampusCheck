import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../apiClient'

function ymd(date) {
  return date.toISOString().slice(0, 10)
}

function defaultStart() {
  const d = new Date()
  d.setDate(d.getDate() - 30)
  return ymd(d)
}

function hrs(v) {
  return Number(v || 0).toFixed(2)
}

export function AdminTeachersPage() {
  const [startDate, setStartDate] = useState(defaultStart)
  const [endDate, setEndDate] = useState(() => ymd(new Date()))
  const [summary, setSummary] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        // /attendance/records returns every teacher with their hours over the range.
        const res = await api.attendanceRecords(startDate, endDate)
        if (cancelled) return
        setSummary(Array.isArray(res?.summary) ? res.summary : [])
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load teachers')
        setSummary([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [startDate, endDate, reloadKey])

  async function removeTeacher(id, name) {
    if (
      !confirm(
        `Permanently remove "${name || 'this teacher'}" and ALL their attendance records and messages? This cannot be undone.`,
      )
    )
      return
    setRemoving(id)
    setError('')
    try {
      await api.removeTeacher(id)
      setReloadKey((k) => k + 1)
    } catch (e) {
      setError(e?.message || 'Failed to remove teacher')
    } finally {
      setRemoving('')
    }
  }

  const rows = useMemo(
    () => summary.map((s) => ({ id: s.worker_id, name: s.name, total: s.total_hours, overtime: s.overtime_hours })),
    [summary],
  )

  return (
    <section className="card">
      <div className="cardHeader">
        <div>
          <div className="sectionLabel">Teachers</div>
          <div className="hint">Hours worked per teacher over the selected range.</div>
        </div>
      </div>

      <div className="recordsToolbar">
        <div className="dateRange">
          <label className="field">
            <span className="fieldLabel">Start</span>
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="fieldLabel">End</span>
            <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>
      </div>

      {error && <div className="statusMessage status-danger">{error}</div>}

      {loading ? (
        <div className="tablePlaceholder">Loading teachers…</div>
      ) : rows.length === 0 ? (
        <div className="tablePlaceholder">No teachers found.</div>
      ) : (
        <div className="tableCard">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Total Hours</th>
                <th>Overtime</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id || r.name}>
                  <td>{r.name}</td>
                  <td>{hrs(r.total)}</td>
                  <td>{hrs(r.overtime)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn btn-danger btnSmall"
                      disabled={!r.id || removing === r.id}
                      onClick={() => removeTeacher(r.id, r.name)}
                    >
                      {removing === r.id ? 'Removing…' : 'Remove'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
