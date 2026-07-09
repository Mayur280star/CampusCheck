import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../apiClient'

export function AdminTeachersPage() {
  const [teachers, setTeachers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadTeachers() {
      setLoading(true)
      setError('')
      try {
        const res = await api.teachers()
        if (cancelled) return
        if (!res?.ok) throw new Error(res?.error || 'Failed to load teachers')
        setTeachers(Array.isArray(res?.teachers) ? res.teachers : [])
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load teachers')
        setTeachers([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadTeachers()
    return () => {
      cancelled = true
    }
  }, [])

  const rows = useMemo(() => {
    return teachers.map((t) => ({
      id: t.worker_id || t.id,
      name: t.name,
      hourlyRate: t.hourly_rate,
    }))
  }, [teachers])

  return (
    <section className="card">
      <div className="cardHeader">
        <div>
          <div className="sectionLabel">Teachers</div>
          <div className="hint">All teachers fetched from database and shown here.</div>
        </div>
        <button className="btn btn-primary" onClick={() => alert('Add Teacher (placeholder)')}>
          Add Teacher
        </button>
      </div>

      {error && <div className="statusMessage" style={{ color: 'crimson', marginBottom: 12 }}>{error}</div>}

      {loading ? (
        <div className="tablePlaceholder">Loading teachers...</div>
      ) : rows.length === 0 ? (
        <div className="tablePlaceholder">No teachers found.</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
                  Name
                </th>
                <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
                  Teacher ID
                </th>
                <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
                  Hourly Rate
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id || r.name}>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>{r.name}</td>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>{r.id}</td>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    {r.hourlyRate ?? 0}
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

