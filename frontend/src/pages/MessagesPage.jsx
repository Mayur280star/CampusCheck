import React, { useCallback, useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { api } from '../apiClient'
import { MessageThread } from '../components/common/MessageThread'

export function MessagesPage({ workerId }) {
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  const load = useCallback(async () => {
    if (!workerId) return
    try {
      const res = await api.workerMessages(workerId)
      if (res?.ok) setMessages(res.messages || [])
      else setError(res?.error || 'Failed to load messages')
    } catch (e) {
      setError(e?.message || 'Failed to load messages')
    } finally {
      setLoading(false)
    }
  }, [workerId])

  useEffect(() => {
    load()
  }, [load])

  async function send() {
    const text = draft.trim()
    if (!text || sending) return
    setSending(true)
    setError('')
    try {
      const res = await api.workerSendMessage(workerId, text)
      if (res?.ok) {
        setMessages(res.messages || [])
        setDraft('')
      } else {
        setError(res?.error || 'Failed to send')
      }
    } catch (e) {
      setError(e?.message || 'Failed to send')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="pageStack">
      <div className="dashboardHeroCard">
        <div>
          <div className="eyebrow">Messages</div>
          <h2>💬 From your admin</h2>
          <p>Messages from the principal/admin. Reply here — for example, the reason you’re absent today.</p>
        </div>
      </div>

      {error && <div className="statusMessage status-danger">{error}</div>}

      <section className="card">
        {loading ? (
          <div className="tablePlaceholder">Loading…</div>
        ) : (
          <MessageThread messages={messages} viewerSide="teacher" />
        )}
        <div className="msgComposer">
          <input
            className="input"
            placeholder="Write a reply…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') send()
            }}
          />
          <button className="btn btnPrimary" disabled={sending || !draft.trim()} onClick={send}>
            <Send size={15} /> Send
          </button>
        </div>
      </section>
    </div>
  )
}
