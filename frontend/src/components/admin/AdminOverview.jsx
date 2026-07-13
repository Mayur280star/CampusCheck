import React, { useEffect, useMemo, useState } from 'react'
import { Activity, CheckCircle2, Server, Users } from 'lucide-react'
import { api } from '../../apiClient'
import { StatCard } from '../common/StatCard'

function formatYmd(d) {
  if (!d) return ''
  if (typeof d === 'string') return d
  try {
    return d.toISOString().slice(0, 10)
  } catch {
    return String(d)
  }
}

export function AdminOverview() {
  const [stats, setStats] = useState(null)
  const [openSessions, setOpenSessions] = useState([])
  const [pending, setPending] = useState([])
  const [approving, setApproving] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      try {
        setLoading(true)
        setError('')

        // Streamlit Overview uses get_overview_stats() and get_open_attendance_sessions()
        // For the current backend, React can load stats via overview endpoint and open sessions from open-sessions.
        const overview = await api.overviewStats()
        const sessions = await api.openSessions()
        const pend = await api.pendingTeachers().catch(() => null)

        if (!alive) return
        setStats(overview?.stats || overview)
        setOpenSessions(sessions?.sessions || [])
        setPending(pend?.pending || [])
      } catch (e) {
        if (!alive) return
        setError(e?.message || 'Failed to load admin overview')
      } finally {
        if (alive) setLoading(false)
      }
    }
    load()
    return () => {
      alive = false
    }
  }, [])

  async function approve(workerId) {
    setApproving(workerId)
    try {
      await api.approveTeacher(workerId)
      const pend = await api.pendingTeachers().catch(() => null)
      setPending(pend?.pending || [])
    } catch (e) {
      setError(e?.message || 'Failed to approve teacher')
    } finally {
      setApproving('')
    }
  }

  async function reject(workerId, name) {
    if (!confirm(`Reject and remove the registration for "${name || 'this teacher'}"? This cannot be undone.`)) return
    setApproving(workerId)
    try {
      await api.removeTeacher(workerId)
      const pend = await api.pendingTeachers().catch(() => null)
      setPending(pend?.pending || [])
    } catch (e) {
      setError(e?.message || 'Failed to reject teacher')
    } finally {
      setApproving('')
    }
  }

  async function forceCheckout(logId) {
    try {
      await api.forceCheckoutOpenSession(logId)
      // Refresh sessions only (stats may not change instantly)
      const sessions = await api.openSessions()
      setOpenSessions(sessions?.sessions || [])
    } catch (e) {
      setError(e?.message || 'Failed to force check-out')
    }
  }

  const tiles = useMemo(() => {
    const s = stats || {}
    return [
      { icon: Users, label: 'Total Teachers', value: s.total ?? '-', caption: 'Registered faculty', status: 'neutral' },
      { icon: CheckCircle2, label: 'Present Today', value: s.present ?? '-', caption: 'Live status', status: 'good' },
      { icon: Activity, label: 'Absent Today', value: s.absent ?? '-', caption: 'Today', status: 'critical' },
      { icon: Activity, label: 'Late Today', value: s.late ?? '-', caption: 'Today', status: 'warning' },
      { icon: Server, label: 'Checked In Now', value: s.currently_checked_in ?? '-', caption: 'Currently', status: 'good' },
    ]
  }, [stats])

  return (
    <div className="pageStack">
      <div className="dashboardHeroCard">
        <div>
          <div className="eyebrow">Admin</div>
          <h2>🏠 Overview</h2>
          <p>Open attendance sessions and daily system overview.</p>
        </div>
      </div>

      {error && <div className="statusMessage status-danger">{error}</div>}

      <div className="statsGrid">
        {tiles.slice(0, 5).map((t) => (
          <StatCard key={t.label} icon={t.icon} label={t.label} value={t.value} caption={t.caption} />
        ))}
      </div>

      {pending.length > 0 && (
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">🔐 Pending approvals ({pending.length})</div>
              <div className="hint">New teachers can’t sign in or check in until you approve them.</div>
            </div>
          </div>
          <div className="rosterList">
            {pending.map((p) => (
              <div key={p.worker_id} className="rosterRow">
                <div className="rosterAvatar rosterAvatarMuted">
                  {(p.name || '?').trim().slice(0, 2).toUpperCase()}
                </div>
                <div className="rosterInfo">
                  <div className="rosterName">{p.name || 'Unnamed'}</div>
                  <div className="rosterMeta">Awaiting approval</div>
                </div>
                <div className="rosterActions">
                  <button
                    className="btn btnPrimary btnSmall"
                    disabled={approving === p.worker_id}
                    onClick={() => approve(p.worker_id)}
                  >
                    {approving === p.worker_id ? '…' : 'Approve'}
                  </button>
                  <button
                    className="btn btn-danger btnSmall"
                    disabled={approving === p.worker_id}
                    onClick={() => reject(p.worker_id, p.name)}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">🕒 Open Attendance Sessions</div>
            <div className="hint">Force check-out for stale sessions when needed.</div>
          </div>
        </div>

        {!loading && (!openSessions || openSessions.length === 0) ? (
          <div className="tablePlaceholder">No open sessions.</div>
        ) : (
          <div className="sectionStack">
            {(openSessions || []).map((log) => {
              const stale = (log?.hours_open || 0) > 16
              const area = log?.area_name ? ` @ ${log.area_name}` : ''
              const label = stale ? '⚠️ STALE' : 'open'

              return (
                <div key={log.id} className="card" style={{ padding: 14, margin: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 900 }}>
                        {log.worker_name}
                        {area}
                        {' — '}in since {log.check_in}
                        {' ('}
                        {label}
                        {')'}
                      </div>
                      <div className="hint">{log.hours_open} hrs open</div>
                    </div>
                    <button className="btn btnSecondary" onClick={() => forceCheckout(log.id)}>
                      Force Check-Out
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

