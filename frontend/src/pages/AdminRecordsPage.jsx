import React, { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Download } from 'lucide-react'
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

function fmtDateTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function downloadCsv(filename, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function AdminRecordsPage() {
  const [startDate, setStartDate] = useState(defaultStart)
  const [endDate, setEndDate] = useState(() => ymd(new Date()))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState([])
  const [detailed, setDetailed] = useState([])
  const [expanded, setExpanded] = useState({})

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await api.attendanceRecords(startDate, endDate)
        if (cancelled) return
        setSummary(Array.isArray(res?.summary) ? res.summary : [])
        setDetailed(Array.isArray(res?.detailed) ? res.detailed : [])
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load attendance records')
        setSummary([])
        setDetailed([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [startDate, endDate])

  const logsByTeacher = useMemo(() => {
    const map = {}
    detailed.forEach((d) => {
      ;(map[d.worker_id] ||= []).push(d)
    })
    return map
  }, [detailed])

  function exportSummary() {
    const rows = [['Teacher', 'Total Hours', 'Overtime Hours']]
    summary.forEach((s) => rows.push([s.name, hrs(s.total_hours), hrs(s.overtime_hours)]))
    downloadCsv(`attendance_summary_${startDate}_${endDate}.csv`, rows)
  }

  function exportDetailed() {
    const rows = [['Teacher', 'Check In', 'Check Out', 'Hours Worked', 'Area']]
    detailed.forEach((d) =>
      rows.push([
        d.name,
        fmtDateTime(d.check_in),
        d.check_out ? fmtDateTime(d.check_out) : 'Still Working',
        hrs(d.hours_worked),
        d.area_name || '',
      ]),
    )
    downloadCsv(`attendance_detailed_${startDate}_${endDate}.csv`, rows)
  }

  const hasData = summary.length > 0

  return (
    <div className="sectionStack">
      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Attendance Records</div>
            <div className="hint">Attendance summary and logs for the selected date range.</div>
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

          <div className="exportActions">
            <button className="btn btnSecondary" onClick={exportSummary} disabled={!hasData}>
              <Download size={16} /> Summary CSV
            </button>
            <button className="btn btnSecondary" onClick={exportDetailed} disabled={!detailed.length}>
              <Download size={16} /> Detailed CSV
            </button>
          </div>
        </div>

        {error && <div className="statusMessage status-danger">{error}</div>}

        {loading ? (
          <div className="tablePlaceholder">Loading records…</div>
        ) : !hasData ? (
          <div className="tablePlaceholder">No teachers found.</div>
        ) : (
          <div className="tableCard">
            <table>
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th>Total Hours</th>
                  <th>Overtime</th>
                  <th>Sessions</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((s) => (
                  <tr key={s.worker_id}>
                    <td>{s.name}</td>
                    <td>{hrs(s.total_hours)}</td>
                    <td>{hrs(s.overtime_hours)}</td>
                    <td>{(logsByTeacher[s.worker_id] || []).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!loading && hasData && (
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Per-teacher logs</div>
              <div className="hint">Expand a teacher to see individual check-in / check-out entries.</div>
            </div>
          </div>

          <div className="teacherGroups">
            {summary.map((s) => {
              const logs = logsByTeacher[s.worker_id] || []
              const open = !!expanded[s.worker_id]
              return (
                <div key={s.worker_id} className="teacherGroup">
                  <button
                    className="teacherGroupHead"
                    onClick={() => setExpanded((prev) => ({ ...prev, [s.worker_id]: !prev[s.worker_id] }))}
                  >
                    <span className="teacherGroupTitle">
                      {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                      {s.name}
                    </span>
                    <span className="teacherGroupMeta">
                      {logs.length} session(s) · {hrs(s.total_hours)} h
                    </span>
                  </button>

                  {open && (
                    <div className="teacherGroupBody">
                      {logs.length === 0 ? (
                        <div className="emptyLogs">No records in this range.</div>
                      ) : (
                        <div className="tableCard">
                          <table>
                            <thead>
                              <tr>
                                <th>Check In</th>
                                <th>Check Out</th>
                                <th>Hours</th>
                                <th>Area</th>
                              </tr>
                            </thead>
                            <tbody>
                              {logs.map((d, i) => (
                                <tr key={`${s.worker_id}-${i}`}>
                                  <td>{fmtDateTime(d.check_in)}</td>
                                  <td>{d.check_out ? fmtDateTime(d.check_out) : 'Still Working'}</td>
                                  <td>{hrs(d.hours_worked)}</td>
                                  <td>{d.area_name || '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
