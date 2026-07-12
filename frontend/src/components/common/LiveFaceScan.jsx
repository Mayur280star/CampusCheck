import React, { useEffect, useRef, useState } from 'react'
import { ScanFace } from 'lucide-react'
import { api } from '../../apiClient'

const FRAME_COUNT = 22
const FRAME_GAP_MS = 200
const CAPTURE_WIDTH = 480

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Captures a short burst of webcam frames and verifies blink-liveness + identity
// via /worker/face-verify. Pass workerId to require the match to be that teacher.
export function LiveFaceScan({ workerId, onResult, cta = 'Scan & verify', hint }) {
  const [cameraStatus, setCameraStatus] = useState('requesting') // requesting | ready | denied | error
  const [cameraError, setCameraError] = useState('')
  const [phase, setPhase] = useState('idle') // idle | preparing | scanning | verifying
  const [progress, setProgress] = useState(0)
  const [instruction, setInstruction] = useState('Follow the on-screen action')

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    async function startCamera() {
      setCameraStatus('requesting')
      setCameraError('')
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraStatus('error')
          setCameraError('Camera not supported in this browser.')
          return
        }
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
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
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
      if (videoRef.current) videoRef.current.srcObject = null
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

  function grabFrame() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return null
    const vw = video.videoWidth || 640
    const vh = video.videoHeight || 480
    const w = CAPTURE_WIDTH
    const h = Math.round((vh / vw) * w)
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.8)
  }

  async function runScan() {
    if (cameraStatus !== 'ready' || phase !== 'idle') return

    // Fetch a fresh randomized challenge (how many blinks are required).
    setPhase('preparing')
    setProgress(0)
    let token = null
    let instr = 'Blink a few times'
    try {
      const ch = await api.livenessChallenge()
      if (ch?.ok) {
        instr = ch.instruction || instr
        token = ch.token
      }
    } catch {
      /* fall back to a default action */
    }
    setInstruction(instr)
    await sleep(1800) // let the user read the action before capture starts

    setPhase('scanning')
    const frames = []
    for (let i = 0; i < FRAME_COUNT; i++) {
      const f = grabFrame()
      if (f) frames.push(f)
      setProgress(Math.round(((i + 1) / FRAME_COUNT) * 100))
      await sleep(FRAME_GAP_MS)
    }

    setPhase('verifying')
    try {
      const res = await api.faceVerify({ frames, workerId, token })
      onResult?.(res)
    } catch (e) {
      onResult?.({ ok: false, error: e?.message || 'Verification failed.' })
    } finally {
      setPhase('idle')
      setProgress(0)
    }
  }

  const preparing = phase === 'preparing'
  const scanning = phase === 'scanning'
  const verifying = phase === 'verifying'

  const statusText =
    cameraStatus === 'ready'
      ? hint || 'Look at the camera and blink a couple of times when scanning.'
      : cameraStatus === 'requesting'
        ? 'Requesting camera permission…'
        : cameraStatus === 'denied'
          ? 'Camera permission denied. Enable it in your browser settings.'
          : cameraError || 'Camera not ready.'

  return (
    <div className="cameraCard">
      <div className="cardHeader">
        <div>
          <div className="cardLabel">Live face check</div>
          <div className="hint">{statusText}</div>
        </div>
        <button
          className="btn btnPrimary"
          disabled={cameraStatus !== 'ready' || preparing || scanning || verifying}
          onClick={runScan}
        >
          <ScanFace size={16} />{' '}
          {verifying ? 'Verifying…' : scanning ? 'Scanning…' : preparing ? 'Get ready…' : cta}
        </button>
      </div>

      <div className="scanStage">
        <video ref={videoRef} className="cameraPreview" playsInline autoPlay muted />
        {(preparing || scanning) && (
          <div className="scanOverlay">
            <div className="scanBlink">
              {scanning ? '● ' : '⏳ '}
              {instruction}
              {scanning ? ' — now' : ' — get ready'}
            </div>
            {scanning && (
              <div className="scanProgress">
                <div className="scanProgressFill" style={{ width: `${progress}%` }} />
              </div>
            )}
          </div>
        )}
      </div>

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  )
}
