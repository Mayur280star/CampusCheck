import React, { useEffect, useRef, useState } from 'react'
import { api } from '../apiClient'
import { StatusMessage } from './StatusMessage'

export function TeacherLogin({ onAuthed }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loginImage, setLoginImage] = useState(null)
  const [cameraStatus, setCameraStatus] = useState('idle')
  const [cameraError, setCameraError] = useState('')

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    async function startCamera() {
      setError('')
      setCameraError('')
      setCameraStatus('requesting')

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraStatus('error')
          setCameraError('Camera not supported in this browser.')
          return
        }

        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        streamRef.current = stream
        setCameraStatus('ready')
      } catch (e) {
        const msg = e?.message || 'Could not access camera.'
        setCameraStatus(String(msg).toLowerCase().includes('denied') ? 'denied' : 'error')
        setCameraError(msg)
      }
    }

    startCamera()

    return () => {
      cancelled = true
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
      if (videoRef.current) videoRef.current.srcObject = null
      setCameraStatus('idle')
    }
  }, [])

  useEffect(() => {
    const videoEl = videoRef.current
    const stream = streamRef.current
    if (!videoEl || !stream) return

    videoEl.srcObject = stream
    videoEl.muted = true
    videoEl.playsInline = true

    const tryPlay = () => videoEl.play().catch(() => {})
    tryPlay()
    videoEl.addEventListener('loadedmetadata', tryPlay)

    return () => videoEl.removeEventListener('loadedmetadata', tryPlay)
  }, [cameraStatus])

  function captureFrameToDataUrl() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) throw new Error('Camera not ready.')

    const w = video.videoWidth || 640
    const h = video.videoHeight || 480
    canvas.width = w
    canvas.height = h

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not available.')
    ctx.drawImage(video, 0, 0, w, h)

    return canvas.toDataURL('image/jpeg', 0.9)
  }

  async function handleCaptureAndLogin() {
    setError('')

    if (cameraStatus !== 'ready') {
      setError(cameraError || 'Camera is not ready yet.')
      return
    }

    setBusy(true)
    try {
      const dataUrl = captureFrameToDataUrl()
      setLoginImage(dataUrl)

      const res = await api.workerLoginByFace(dataUrl)
      if (!res?.ok) throw new Error(res?.error || 'Login failed')

      const worker = res?.worker
      const nextId = String(worker?.worker_id || worker?.id || '')
      if (!nextId) throw new Error('Matched user id missing.')

      onAuthed({ userId: nextId })
    } catch (e) {
      setError(e?.message || 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  const cameraText =
    cameraStatus === 'ready'
      ? 'Camera ready. Position your face clearly before login.'
      : cameraStatus === 'requesting'
        ? 'Requesting camera permission...'
        : cameraStatus === 'denied'
          ? 'Camera permission denied. Enable camera access in your browser settings.'
          : cameraError || 'Camera not ready.'

  return (
    <div>
      <div className="sectionLabel">Teacher login</div>
      <div className="hint">Use face recognition to enter your attendance dashboard.</div>
      <StatusMessage>{error}</StatusMessage>

      <div className="cameraCard">
        <div className="cardHeader">
          <div>
            <div className="cardLabel">Camera</div>
            <div className="hint">{cameraText}</div>
          </div>
          <button className="btn btnPrimary" disabled={busy || cameraStatus !== 'ready'} onClick={handleCaptureAndLogin}>
            {busy ? 'Recognising...' : 'Capture and Login'}
          </button>
        </div>

        <video ref={videoRef} className="cameraPreview" playsInline autoPlay muted />

        {loginImage && (
          <div className="previewBlock">
            <div className="cardLabel">Captured preview</div>
            <img className="imagePreview" src={loginImage} alt="Captured preview" />
          </div>
        )}

        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </div>
    </div>
  )
}
