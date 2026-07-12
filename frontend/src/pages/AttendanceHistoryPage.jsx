import React, { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CheckCircle2, Clock, Timer } from 'lucide-react'
import { api } from '../apiClient'
import { StatCard } from '../components/common/StatCard'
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

function dayLabel(dayIso) {
  const d = new Date(`${dayIso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dayIso
  return d.toLocaleDateString([], { day: '2-digit', month: 'short' })
}

export function AttendanceHistoryPage({ workerId }) {
  const [worker, setWorker] = useState(null)
  const [today, setToday] = useState(null)
  const [startDate, setStartDate] = useState(defaultStart)
  const [endDate, setEndDate] = useState(() => ymd(new Date()))
  const [summary, setSummary] = useState(null)
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Identity + live status (once per teacher).
  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!workerId) return
      try {
        const me = await api.workerMe(workerId)
        if (!cancelled && me?.ok) setWorker(me.worker)
      } catch {
        /* name falls back below */
      }
      try {
        const st = await api.workerTodayStatus(workerId)
        if (!cancelled && st?.ok) setToday(st.status)
      } catch {
        /* status banner degrades gracefully */
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [workerId])

  // History for the selected range.
  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!workerId) return
      setLoading(true)
      setError('')
      try {
        const res = await api.workerHistory(workerId, startDate, endDate)
        if (cancelled) return
        if (!res?.ok) throw new Error(res?.error || 'Failed to load attendance history')
        setSummary(res.summary || null)
        setLogs(Array.isArray(res.logs) ? res.logs : [])
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load attendance history')
        setSummary(null)
        setLogs([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [workerId, startDate, endDate])

  const name = worker?.name || 'there'
  const checkedIn = !!today?.checked_in

  // Hours per active day (most recent 14), for the chart.
  const dailyHours = useMemo(() => {
    const byDay = {}
    logs.forEach((l) => {
      if (!l.check_in) return
      const day = l.check_in.slice(0, 10)
      byDay[day] = (byDay[day] || 0) + (Number(l.hours_worked) || 0)
    })
    return Object.entries(byDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([day, h]) => ({ label: dayLabel(day), value: Math.round(h * 100) / 100 }))
  }, [logs])

  return (
    <div className="page dashboardPage">
      <section className="hero workerHero">
        <div>
          <div className="eyebrow">Attendance history</div>
          <h1 className="heroTitle">Hi {name}, here’s your record</h1>
          <p className="heroSubtitle">
            {checkedIn
              ? `You’re checked in since ${today?.since}.`
              : today?.sessions_today > 0
                ? `Not checked in right now — ${today.sessions_today} session(s) · ${today.hours_today} h today.`
                : 'You haven’t checked in yet today.'}
          </p>
        </div>
        <span className={`heroBadge ${checkedIn ? 'badgeLive' : ''}`}>
          <span className={`liveDot ${checkedIn ? 'liveDotOn' : ''}`} />
          {checkedIn ? 'Checked in' : 'Not checked in'}
        </span>
      </section>

      <div className="statsGrid">
        <StatCard icon={Clock} label="Total Hours" value={hrs(summary?.total_hours)} caption="Selected range" />
        <StatCard icon={CalendarDays} label="Days Present" value={summary?.days_present ?? '—'} caption="Distinct days" />
        <StatCard icon={CheckCircle2} label="Sessions" value={summary?.sessions ?? '—'} caption="Check-ins" />
        <StatCard icon={Timer} label="Overtime" value={hrs(summary?.overtime_hours)} caption="Hours over 8/session" />
      </div>

      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Hours per day</div>
            <div className="hint">Your logged hours across recent active days in this range.</div>
          </div>
        </div>
        {loading ? (
          <div className="tablePlaceholder">Loading chart…</div>
        ) : (
          <BarChart data={dailyHours} unit="h" emptyLabel="No hours logged in this range yet." />
        )}
      </section>

      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Your sessions</div>
            <div className="hint">Every check-in / check-out in the selected date range.</div>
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
          <div className="tablePlaceholder">Loading your history…</div>
        ) : logs.length === 0 ? (
          <div className="tablePlaceholder">No sessions recorded in this range.</div>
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
                {logs.map((l, i) => (
                  <tr key={`${l.check_in}-${i}`}>
                    <td>{fmtDateTime(l.check_in)}</td>
                    <td>{l.check_out ? fmtDateTime(l.check_out) : 'Still Working'}</td>
                    <td>{hrs(l.hours_worked)}</td>
                    <td>{l.area_name || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
