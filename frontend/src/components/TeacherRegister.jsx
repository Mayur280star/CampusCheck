import React, { useEffect, useRef, useState } from 'react'
import { api } from '../apiClient'
import { StatusMessage } from './StatusMessage'

export function TeacherRegister({ teacherName: initialName, onAuthed }) {
  const [teacherName, setTeacherName] = useState(initialName || '')
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [signupImage, setSignupImage] = useState(null)
  const [signupBusy, setSignupBusy] = useState(false)
  const [cameraStatus, setCameraStatus] = useState('idle')
  const [cameraError, setCameraError] = useState('')

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    async function startCamera() {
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

    try {
      const sampleW = Math.min(60, Math.floor(w * 0.25))
      const sampleH = Math.min(60, Math.floor(h * 0.25))
      const x = Math.max(0, Math.floor(w * 0.5 - sampleW / 2))
      const y = Math.max(0, Math.floor(h * 0.5 - sampleH / 2))
      const img = ctx.getImageData(x, y, sampleW, sampleH)

      let total = 0
      const px = img.data.length / 4
      for (let i = 0; i < img.data.length; i += 4) {
        total += (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3
      }

      if (total / px < 5) return null
    } catch {
      // Ignore sampling errors and let the backend validate the image.
    }

    return canvas.toDataURL('image/jpeg', 0.9)
  }

  async function handleCapture() {
    setError('')
    try {
      if (cameraStatus !== 'ready') {
        setError(cameraError || 'Camera is not ready yet.')
        return
      }

      const video = videoRef.current
      if (!video) {
        setError('Camera not available.')
        return
      }

      const ensureFrame = async () => {
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
        for (let i = 0; i < 30; i++) {
          if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
            await new Promise((resolve) => requestAnimationFrame(() => resolve()))
            const dataUrl = captureFrameToDataUrl()
            if (dataUrl && dataUrl.length > 12000) return dataUrl
          }
          await wait(60)
        }
        return captureFrameToDataUrl()
      }

      const dataUrl = await ensureFrame()
      if (!dataUrl || typeof dataUrl !== 'string') {
        setError('Capture produced no image data.')
        return
      }

      setSignupImage(dataUrl)
    } catch (e) {
      setError(e?.message || 'Capture failed')
    }
  }

  async function handleTeacherSignupByFace() {
    setError('')
    if (!teacherName.trim()) {
      setError('Enter your full name for registration.')
      return
    }
    if (!signupImage) {
      setError('Capture a face image first.')
      return
    }

    setSignupBusy(true)
    try {
      const res = await api.workerSignupByFace(teacherName.trim(), signupImage)
      if (!res?.ok) throw new Error(res?.error || 'Signup failed')

      // New teachers start pending — an admin must approve before they can sign
      // in. So we DON'T auto-log-in; we show a confirmation instead.
      setSubmitted(true)
    } catch (e) {
      setError(e?.message || 'Signup failed')
    } finally {
      setSignupBusy(false)
    }
  }

  const cameraText =
    cameraStatus === 'ready'
      ? 'Camera ready. Capture a clear front-facing image.'
      : cameraStatus === 'requesting'
        ? 'Requesting camera permission...'
        : cameraError || 'Camera not ready.'

  if (submitted) {
    return (
      <div>
        <div className="sectionLabel">Registration submitted ✅</div>
        <div className="statusMessage status-success">
          Thanks, {teacherName.trim() || 'teacher'} — your registration is now <strong>awaiting admin
          approval</strong>. You'll be able to sign in and check in once your admin approves you.
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="sectionLabel">Teacher registration</div>
      <div className="hint">Create a teacher account with a name and face capture.</div>
      <StatusMessage>{error}</StatusMessage>

      <label className="field">
        <span className="fieldLabel">Full name</span>
        <input className="input" value={teacherName} onChange={(e) => setTeacherName(e.target.value)} placeholder="Full name" disabled={signupBusy} />
      </label>

      <div className="cameraCard">
        <div className="cardHeader">
          <div>
            <div className="cardLabel">Face capture</div>
            <div className="hint">{cameraText}</div>
          </div>
          <button className="btn btnSecondary" disabled={signupBusy || cameraStatus !== 'ready'} onClick={handleCapture}>
            Capture
          </button>
        </div>

        <video ref={videoRef} className="cameraPreview" playsInline autoPlay muted />

        {signupImage && (
          <div className="previewBlock">
            <div className="cardLabel">Captured preview</div>
            <img className="imagePreview" src={signupImage} alt="Signup preview" />
          </div>
        )}

        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </div>

      <div className="formActions">
        <button className="btn btnPrimary" disabled={signupBusy} onClick={handleTeacherSignupByFace}>
          {signupBusy ? 'Registering...' : 'Register Teacher'}
        </button>
      </div>
    </div>
  )
}
