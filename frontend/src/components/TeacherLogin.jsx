import React, { useState } from 'react'
import { StatusMessage } from './StatusMessage'
import { LiveFaceScan } from './common/LiveFaceScan'

export function TeacherLogin({ onAuthed }) {
  const [error, setError] = useState('')

  function handleResult(res) {
    if (res?.ok) {
      const worker = res.worker
      const id = String(worker?.worker_id || worker?.id || '')
      if (!id) {
        setError('Matched user id missing.')
        return
      }
      onAuthed({ userId: id })
    } else {
      setError(res?.error || 'Login failed')
    }
  }

  return (
    <div>
      <div className="sectionLabel">Teacher login</div>
      <div className="hint">Face recognition with a live blink check — a photo of you won&apos;t get in.</div>
      <StatusMessage>{error}</StatusMessage>

      <LiveFaceScan
        onResult={handleResult}
        cta="Start face login"
        hint="Press start, then follow the live steps — blink and turn your head."
      />
    </div>
  )
}
