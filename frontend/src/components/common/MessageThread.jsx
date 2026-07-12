import React from 'react'

// Chat-style thread. Messages from `viewerSide` ('admin' | 'teacher') sit on the
// right; the other party's on the left.
export function MessageThread({ messages, viewerSide }) {
  if (!messages || messages.length === 0) {
    return <div className="tablePlaceholder">No messages yet.</div>
  }
  return (
    <div className="msgThread">
      {messages.map((m) => (
        <div key={m.id} className={`msgBubble ${m.sender === viewerSide ? 'msgMine' : 'msgTheirs'}`}>
          <div className="msgBody">{m.body}</div>
          <div className="msgMeta">
            {m.sender === 'admin' ? 'Admin' : 'Teacher'}
            {m.created_at_ist ? ` · ${m.created_at_ist}` : ''}
          </div>
        </div>
      ))}
    </div>
  )
}
