import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Clock, MapPin, MessageSquare, Send, UserCheck, Users, UserX, X } from 'lucide-react'
import { api } from '../apiClient'
import { StatCard } from '../components/common/StatCard'
import { MessageThread } from '../components/common/MessageThread'

const ASK_TEMPLATE =
  "Hi, we noticed you haven't checked in today. Could you let us know why you're absent?"

function initials(name) {
  if (!name) return '?'
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || '?'
  )
}

export function AttendanceTodayPage() {
  const [roster, setRoster] = useState(null)
  const [threads, setThreads] = useState({}) // worker_id -> thread summary
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activeWorker, setActiveWorker] = useState(null)
  const [thread, setThread] = useState([])
  const [threadLoading, setThreadLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [marking, setMarking] = useState('')

  const loadRoster = useCallback(async () => {
    setError('')
    try {
      const [r, t] = await Promise.all([api.todayRoster(), api.messageThreads().catch(() => null)])
      if (r?.ok) setRoster(r.roster)
      else setError(r?.error || "Failed to load today's attendance")
      const map = {}
      ;(t?.threads || []).forEach((x) => {
        map[x.worker_id] = x
      })
      setThreads(map)
    } catch (e) {
      setError(e?.message || "Failed to load today's attendance")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadRoster()
  }, [loadRoster])

  async function openThread(w) {
    setActiveWorker(w)
    setThread([])
    setDraft('')
    setThreadLoading(true)
    try {
      const res = await api.adminThread(w.worker_id)
      if (res?.ok) setThread(res.messages || [])
    } catch (e) {
      setError(e?.message || 'Failed to load conversation')
    } finally {
      setThreadLoading(false)
      loadRoster() // opening marks replies read → refresh badges
    }
  }

  function closeThread() {
    setActiveWorker(null)
    setThread([])
    setDraft('')
  }

  async function markPresent(a) {
    if (!confirm(`Mark ${a.name || 'this teacher'} present manually? Use this only when their device can't check in.`)) return
    setMarking(a.worker_id)
    setError('')
    try {
      const res = await api.adminManualCheckIn(a.worker_id)
      if (res?.status) await loadRoster()
      else setError(res?.msg || 'Could not mark present')
    } catch (e) {
      setError(e?.message || 'Could not mark present')
    } finally {
      setMarking('')
    }
  }

  async function send(bodyOverride) {
    const text = (bodyOverride ?? draft).trim()
    if (!text || !activeWorker || sending) return
    setSending(true)
    try {
      const res = await api.adminSendMessage(activeWorker.worker_id, text)
      if (res?.ok) {
        setThread(res.messages || [])
        setDraft('')
      } else {
        setError(res?.error || 'Failed to send message')
      }
      loadRoster()
    } catch (e) {
      setError(e?.message || 'Failed to send message')
    } finally {
      setSending(false)
    }
  }

  const present = roster?.present || []
  const absent = roster?.absent || []

  return (
    <div className="pageStack">
      <div className="dashboardHeroCard">
        <div>
          <div className="eyebrow">Admin</div>
          <h2>📋 Today’s Attendance</h2>
          <p>
            {roster?.date ? `${roster.date} — ` : ''}see who’s in, and follow up with anyone who’s absent.
          </p>
        </div>
      </div>

      {error && <div className="statusMessage status-danger">{error}</div>}

      <div className="statsGrid">
        <StatCard icon={Users} label="Total Teachers" value={roster?.total ?? '—'} caption="Registered" />
        <StatCard icon={CheckCircle2} label="Present Today" value={roster?.present_count ?? '—'} caption="Checked in" />
        <StatCard icon={UserX} label="Absent Today" value={roster?.absent_count ?? '—'} caption="Not yet in" />
      </div>

      <div className="rosterGrid">
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">✅ Present ({present.length})</div>
              <div className="hint">Teachers who checked in today.</div>
            </div>
          </div>
          {loading ? (
            <div className="tablePlaceholder">Loading…</div>
          ) : present.length === 0 ? (
            <div className="tablePlaceholder">Nobody has checked in yet.</div>
          ) : (
            <div className="rosterList">
              {present.map((p) => (
                <div key={p.worker_id} className="rosterRow">
                  <div className="rosterAvatar">{initials(p.name)}</div>
                  <div className="rosterInfo">
                    <div className="rosterName">
                      {p.name}
                      {p.checked_in_now && <span className="rosterBadge badgeIn">in now</span>}
                    </div>
                    <div className="rosterMeta">
                      <Clock size={12} /> {p.check_in_ist}
                      {p.area_name ? (
                        <>
                          {' · '}
                          <MapPin size={12} /> {p.area_name}
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">🚫 Absent ({absent.length})</div>
              <div className="hint">Reach out to ask why they’re not in.</div>
            </div>
          </div>
          {loading ? (
            <div className="tablePlaceholder">Loading…</div>
          ) : absent.length === 0 ? (
            <div className="tablePlaceholder">Everyone is present today. 🎉</div>
          ) : (
            <div className="rosterList">
              {absent.map((a) => {
                const th = threads[a.worker_id]
                return (
                  <div key={a.worker_id} className="rosterRow">
                    <div className="rosterAvatar rosterAvatarMuted">{initials(a.name)}</div>
                    <div className="rosterInfo">
                      <div className="rosterName">
                        {a.name}
                        {th?.unread_from_teacher > 0 && (
                          <span className="rosterBadge badgeReply">{th.unread_from_teacher} new reply</span>
                        )}
                      </div>
                      <div className="rosterMeta">
                        {a.department || 'Absent today'}
                        {th ? ` · ${th.last_sender === 'teacher' ? 'replied' : 'asked'} ${th.last_at_ist}` : ''}
                      </div>
                    </div>
                    <div className="rosterActions">
                      <button
                        className="btn btnSecondary btnSmall"
                        disabled={marking === a.worker_id}
                        onClick={() => markPresent(a)}
                        title="Mark present manually (device fallback)"
                      >
                        <UserCheck size={14} /> {marking === a.worker_id ? '…' : 'Present'}
                      </button>
                      <button className="btn btnSecondary btnSmall" onClick={() => openThread(a)}>
                        <MessageSquare size={14} /> {th ? 'View' : 'Ask'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {activeWorker && (
        <div className="msgModalOverlay" onClick={closeThread}>
          <div className="msgModal" onClick={(e) => e.stopPropagation()}>
            <div className="msgModalHead">
              <div>
                <div className="sectionLabel">{activeWorker.name}</div>
                <div className="hint">They’ll see this in their app under “Messages”.</div>
              </div>
              <button className="iconButton" onClick={closeThread} title="Close">
                <X size={18} />
              </button>
            </div>

            {threadLoading ? (
              <div className="tablePlaceholder">Loading…</div>
            ) : (
              <MessageThread messages={thread} viewerSide="admin" />
            )}

            <div className="msgQuick">
              <button className="chipButton" disabled={sending} onClick={() => send(ASK_TEMPLATE)}>
                Ask “why absent today?”
              </button>
            </div>

            <div className="msgComposer">
              <input
                className="input"
                placeholder="Type a message…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') send()
                }}
              />
              <button className="btn btnPrimary" disabled={sending || !draft.trim()} onClick={() => send()}>
                <Send size={15} /> Send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
