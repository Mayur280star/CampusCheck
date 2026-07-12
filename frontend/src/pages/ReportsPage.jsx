import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../apiClient'
import { BarChart } from '../components/common/BarChart'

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

export function ReportsPage() {
  const [startDate, setStartDate] = useState(defaultStart)
  const [endDate, setEndDate] = useState(() => ymd(new Date()))
  const [summary, setSummary] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await api.attendanceRecords(startDate, endDate)
        if (cancelled) return
        setSummary(Array.isArray(res?.summary) ? res.summary : [])
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load reports')
        setSummary([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [startDate, endDate])

  // Top teachers by hours, for the chart.
  const chartData = useMemo(
    () =>
      [...summary]
        .sort((a, b) => (b.total_hours || 0) - (a.total_hours || 0))
        .slice(0, 12)
        .map((s) => ({ label: s.name, value: Math.round((s.total_hours || 0) * 100) / 100 })),
    [summary],
  )

  return (
    <div className="pageStack">
      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Reports</div>
            <div className="hint">Total hours logged per teacher over the selected range.</div>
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
          <div className="tablePlaceholder">Loading chart…</div>
        ) : (
          <BarChart data={chartData} unit="h" emptyLabel="No attendance in this range yet." />
        )}
      </section>

      <section className="card tableCard">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Breakdown</div>
            <div className="hint">Per-teacher hours and overtime.</div>
          </div>
        </div>

        {loading ? (
          <div className="tablePlaceholder">Loading…</div>
        ) : summary.length === 0 ? (
          <div className="tablePlaceholder">No teachers found.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Teacher</th>
                <th>Total Hours</th>
                <th>Overtime</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((s) => (
                <tr key={s.worker_id}>
                  <td>{s.name}</td>
                  <td>{hrs(s.total_hours)}</td>
                  <td>{hrs(s.overtime_hours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
