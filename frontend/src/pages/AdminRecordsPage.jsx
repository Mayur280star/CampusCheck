import React, { useEffect, useState } from 'react'
import { api } from '../apiClient'

function formatDate(d) {
  if (!d) return ''
  const dt = typeof d === 'string' ? new Date(d) : d
  if (Number.isNaN(dt.getTime())) return ''
  return dt.toISOString().slice(0, 10)
}

export function AdminRecordsPage() {
  const [startDate, setStartDate] = useState(() => formatDate(new Date().toISOString()))
  const [endDate, setEndDate] = useState(() => formatDate(new Date().toISOString()))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rows, setRows] = useState([])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await api.attendanceRecords(startDate, endDate)
        if (cancelled) return
        const detailed = Array.isArray(res?.detailed) ? res.detailed : []

        // teachers are mapped to workers, so the teacher column is worker `name`.
        const mapped = detailed.map((d) => ({
          teacher: d.name,
          date: d.check_in ? d.check_in.slice(0, 10) : '',
          status: d.check_out ? 'Checked Out' : 'Checked In',
          worker_id: d.worker_id,
          check_in: d.check_in,
          check_out: d.check_out,
          area_name: d.area_name,
        }))

        setRows(mapped)
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load attendance records')
        setRows([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [startDate, endDate])

  return (
    <section className="card tableCard">
      <div className="cardHeader">
        <div>
          <div className="sectionLabel">Attendance Records</div>
          <div className="hint">Teachers (mapped to workers) attendance logs.</div>
        </div>
        <button className="btn btn-secondary" disabled>
          Filter Records
        </button>
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <label className="field" style={{ margin: 0 }}>
          <span className="fieldLabel">Start</span>
          <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span className="fieldLabel">End</span>
          <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </label>
      </div>

      {error && <div className="statusMessage" style={{ color: 'crimson', marginBottom: 12 }}>{error}</div>}

      {loading ? (
        <div className="tablePlaceholder">Loading records...</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>Teacher</th>
              <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>Date</th>
              <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>Status</th>
              <th style={{ textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ padding: '12px 10px' }}>
                  No records found.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => (
                <tr key={`${r.worker_id}-${r.date}-${idx}`}>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>{r.teacher}</td>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>{r.date}</td>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>{r.status}</td>
                  <td style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <button className="btn btn-secondary" onClick={() => alert(`Worker: ${r.worker_id}`)}>
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}
    </section>
  )
}

