import React, { useEffect, useRef, useState } from 'react'
import { ScanFace, Check } from 'lucide-react'
import { api } from '../../apiClient'

// MediaPipe assets loaded from CDN (no bundling). wasm version MUST match the
// installed @mediapipe/tasks-vision package version.
const MP_VERSION = '0.10.35'
const WASM_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

const CAPTURE_WIDTH = 480

// Liveness tuning. Blink blendshape scores swing ~0 (open) → ~1 (shut).
const BLINK_CLOSED = 0.5
const BLINK_OPEN = 0.3
const YAW_NEED = 0.16 // required left→right head-turn range (normalised)
const FRONTAL_TOL = 0.08 // |yaw - 0.5| under this = looking straight ahead
const MIN_FACE_W = 0.18 // face narrower than this (of frame) = too far
const CAPTURE_EVERY_MS = 250
const OVERALL_TIMEOUT_MS = 45000

// Action thresholds (MediaPipe blendshape scores, 0..1).
const MOUTH_MIN = 0.4 // jawOpen to count "mouth open"
const SMILE_MIN = 0.4 // mouth-smile to count "smile"

// Anti-spoof (photo / phone-screen): a real face is 3-D — the nose sits well
// forward of the ears — whereas a face shown on a flat photo or phone screen is
// nearly planar. We track the largest nose-vs-cheek depth (from MediaPipe's 3-D
// landmarks) seen during the scan and reject if it never looks three-dimensional.
// Cheap: just arithmetic on landmarks we already have — no extra model to deploy.
const FLATNESS_MIN = 0.3 // tune per camera; the measured value is logged to the console

// The guided steps are built per-attempt from a randomized, server-signed
// sequence. Framing ('center') is always first; the rest vary each time.
const CENTER_STEP = { key: 'center', action: 'center', label: 'Center your face', help: 'Look straight at the camera' }

function stepFromAction(a) {
  if (a?.action === 'blink') {
    const n = a.times || 2
    return { key: 'blink', action: 'blink', need: n, label: `Blink ${n}×`, help: `Blink ${n} times` }
  }
  if (a?.action === 'turn') return { key: 'turn', action: 'turn', label: 'Turn head', help: 'Slowly turn your head left, then right' }
  if (a?.action === 'mouth') return { key: 'mouth', action: 'mouth', label: 'Open mouth', help: 'Open your mouth wide' }
  if (a?.action === 'smile') return { key: 'smile', action: 'smile', label: 'Smile', help: 'Give a big smile' }
  return null
}

function buildSteps(seq) {
  return [CENTER_STEP, ...(seq || []).map(stepFromAction).filter(Boolean)]
}

// Fallback when the server challenge can't be fetched — still randomized so it
// isn't predictable.
function randomSequence() {
  const pool = ['blink', 'turn', 'mouth', 'smile']
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, 2 + Math.round(Math.random())).map((a) =>
    a === 'blink' ? { action: 'blink', times: 2 + Math.round(Math.random()) } : { action: a },
  )
}

const DEFAULT_STEPS = buildSteps([{ action: 'blink', times: 2 }, { action: 'turn' }])

function freshMachine() {
  return { step: 0, blinks: 0, blinkState: 'open', yawMin: 1, yawMax: 0, lastCap: 0, maxDepth: 0, done: false }
}

// Captures a live face check: guides blink + head-turn on-device (MediaPipe),
// then sends one clear frame to the server for identity. Pass workerId to require
// the match to be that specific teacher.
export function LiveFaceScan({ workerId, onResult, cta = 'Start face check', hint }) {
  const [cameraStatus, setCameraStatus] = useState('requesting') // requesting | ready | denied | error
  const [cameraError, setCameraError] = useState('')
  const [modelStatus, setModelStatus] = useState('loading') // loading | ready | error
  const [running, setRunning] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [steps, setSteps] = useState(DEFAULT_STEPS)
  const [stepIndex, setStepIndex] = useState(0)
  const [blinkCount, setBlinkCount] = useState(0)
  const [turnProgress, setTurnProgress] = useState(0)
  const [liveHint, setLiveHint] = useState('')

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const landmarkerRef = useRef(null)
  const rafRef = useRef(null)
  const runningRef = useRef(false)
  const smRef = useRef(freshMachine())
  const stepsRef = useRef(DEFAULT_STEPS)
  const tokenRef = useRef(null)
  const bestFrameRef = useRef(null)
  const timeoutRef = useRef(null)

  // ---- Camera ----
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

  // ---- Face model (MediaPipe FaceLandmarker) ----
  useEffect(() => {
    let cancelled = false
    async function init() {
      setModelStatus('loading')
      try {
        // Lazy-loaded so MediaPipe (~300 KB) only downloads when the scanner opens.
        const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
        const vision = await FilesetResolver.forVisionTasks(WASM_CDN)
        const opts = {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 2, // detect a 2nd person so we can reject "someone else in frame"
          outputFaceBlendshapes: true,
        }
        let fl
        try {
          fl = await FaceLandmarker.createFromOptions(vision, opts)
        } catch {
          // Some devices lack a usable WebGL delegate — fall back to CPU.
          fl = await FaceLandmarker.createFromOptions(vision, {
            ...opts,
            baseOptions: { ...opts.baseOptions, delegate: 'CPU' },
          })
        }
        if (cancelled) {
          fl.close?.()
          return
        }
        landmarkerRef.current = fl
        setModelStatus('ready')
      } catch {
        if (!cancelled) setModelStatus('error')
      }
    }
    init()
    return () => {
      cancelled = true
      landmarkerRef.current?.close?.()
      landmarkerRef.current = null
    }
  }, [])

  // Cleanup any running loop/timeout on unmount.
  useEffect(() => {
    return () => {
      runningRef.current = false
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  function grabFrame() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || !video.videoWidth) return null
    const w = CAPTURE_WIDTH
    const h = Math.round((video.videoHeight / video.videoWidth) * w)
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, w, h) // unmirrored true pixels (the preview is CSS-mirrored only)
    return canvas.toDataURL('image/jpeg', 0.85)
  }

  function stopLoop() {
    runningRef.current = false
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = null
  }

  function fail(error) {
    stopLoop()
    setRunning(false)
    smRef.current = freshMachine()
    onResult?.({ ok: false, error })
  }

  async function finish() {
    const sm = smRef.current
    if (sm.done) return
    sm.done = true
    stopLoop()
    setRunning(false)

    // Passive anti-spoof: if the face never showed real 3-D depth, it's likely a
    // photo or a phone screen held up to the camera.
    if (typeof console !== 'undefined') console.debug('[liveness] max face depth ratio:', sm.maxDepth.toFixed(3))
    if (sm.maxDepth < FLATNESS_MIN) {
      smRef.current = freshMachine()
      bestFrameRef.current = null
      onResult?.({ ok: false, error: 'This looks like a photo or a screen — please use your real face.' })
      return
    }

    setVerifying(true)
    const frame = bestFrameRef.current || grabFrame()
    if (!frame) {
      setVerifying(false)
      onResult?.({ ok: false, error: 'Could not capture a clear frame — try again.' })
      return
    }
    try {
      const res = await api.workerLoginByFace(frame, workerId ?? null, tokenRef.current)
      onResult?.(res)
    } catch (e) {
      onResult?.({ ok: false, error: e?.message || 'Verification failed.' })
    } finally {
      setVerifying(false)
      smRef.current = freshMachine()
      bestFrameRef.current = null
    }
  }

  function advance() {
    const sm = smRef.current
    sm.step += 1
    if (sm.step >= stepsRef.current.length) {
      finish()
    } else {
      setStepIndex(sm.step)
      setBlinkCount(0)
      setTurnProgress(0)
      setLiveHint('')
    }
  }

  function process(results) {
    const sm = smRef.current
    if (sm.done) return
    const faces = results?.faceLandmarks || []
    if (faces.length === 0) {
      setLiveHint('Bring your face into view')
      return
    }
    if (faces.length > 1) {
      setLiveHint('Only you should be in frame')
      return
    }

    const lm = faces[0]
    const cats = results.faceBlendshapes?.[0]?.categories || []
    const score = (name) => cats.find((c) => c.categoryName === name)?.score ?? 0
    const blink = (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2
    const jawOpen = score('jawOpen')
    const smile = (score('mouthSmileLeft') + score('mouthSmileRight')) / 2

    // Yaw proxy: nose-tip x relative to the face's left/right edges. ~0.5 = frontal.
    const noseX = lm[1].x
    const leftX = lm[234].x
    const rightX = lm[454].x
    const faceW = Math.abs(rightX - leftX)
    const yaw = (noseX - leftX) / ((rightX - leftX) || 1e-6)
    const frontal = Math.abs(yaw - 0.5) < FRONTAL_TOL
    const eyesOpen = blink < BLINK_OPEN

    // 3-D depth signal for anti-spoof: how far the nose sits in front of the
    // cheeks (z), normalised by face width. Real faces spike high; flat photos
    // stay low. Track the max seen this scan.
    const depth = Math.abs((lm[234].z + lm[454].z) / 2 - lm[1].z) / (faceW || 1e-6)
    if (depth > sm.maxDepth) sm.maxDepth = depth

    // Continuously keep the clearest frontal, eyes-open frame for identity.
    const now = performance.now()
    if (frontal && eyesOpen && faceW > 0.2 && now - sm.lastCap > CAPTURE_EVERY_MS) {
      const f = grabFrame()
      if (f) {
        bestFrameRef.current = f
        sm.lastCap = now
      }
    }

    const step = stepsRef.current[sm.step]
    if (!step) return

    if (step.key === 'center') {
      if (faceW < MIN_FACE_W) return setLiveHint('Move a little closer')
      if (!frontal) return setLiveHint('Look straight at the camera')
      setLiveHint('')
      advance()
    } else if (step.key === 'blink') {
      if (sm.blinkState === 'open' && blink > BLINK_CLOSED) {
        sm.blinkState = 'closed'
      } else if (sm.blinkState === 'closed' && blink < BLINK_OPEN) {
        sm.blinkState = 'open'
        sm.blinks += 1
        setBlinkCount(sm.blinks)
      }
      if (sm.blinks >= step.need) return advance()
      const left = step.need - sm.blinks
      setLiveHint(`Blink ${left} more time${left > 1 ? 's' : ''}`)
    } else if (step.key === 'turn') {
      sm.yawMin = Math.min(sm.yawMin, yaw)
      sm.yawMax = Math.max(sm.yawMax, yaw)
      const range = sm.yawMax - sm.yawMin
      setTurnProgress(Math.min(1, range / YAW_NEED))
      if (range >= YAW_NEED) return advance()
      setLiveHint('Slowly turn your head left, then right')
    } else if (step.key === 'mouth') {
      setTurnProgress(Math.min(1, jawOpen / MOUTH_MIN))
      if (jawOpen >= MOUTH_MIN) return advance()
      setLiveHint('Open your mouth wide')
    } else if (step.key === 'smile') {
      setTurnProgress(Math.min(1, smile / SMILE_MIN))
      if (smile >= SMILE_MIN) return advance()
      setLiveHint('Give a big smile')
    }
  }

  function loop() {
    if (!runningRef.current) return
    const video = videoRef.current
    const lm = landmarkerRef.current
    if (video && lm && video.readyState >= 2 && video.videoWidth) {
      try {
        const results = lm.detectForVideo(video, performance.now())
        process(results)
      } catch {
        /* transient detect error — keep looping */
      }
    }
    rafRef.current = requestAnimationFrame(loop)
  }

  async function start() {
    if (cameraStatus !== 'ready' || modelStatus !== 'ready' || running || verifying) return

    // Fetch a fresh, server-signed randomized action sequence for this attempt
    // (falls back to a locally-randomized one if the request fails).
    let seq = null
    let token = null
    try {
      const res = await api.livenessSequence()
      if (res?.ok && Array.isArray(res.steps) && res.steps.length) {
        seq = res.steps
        token = res.token || null
      }
    } catch {
      /* fall back below */
    }
    const nextSteps = buildSteps(seq || randomSequence())
    stepsRef.current = nextSteps
    tokenRef.current = token
    setSteps(nextSteps)

    smRef.current = freshMachine()
    bestFrameRef.current = null
    setStepIndex(0)
    setBlinkCount(0)
    setTurnProgress(0)
    setLiveHint('')
    setRunning(true)
    runningRef.current = true
    timeoutRef.current = setTimeout(
      () => fail('Liveness check timed out — make sure your face is well lit and try again.'),
      OVERALL_TIMEOUT_MS,
    )
    rafRef.current = requestAnimationFrame(loop)
  }

  // ---- Status line ----
  const busy = running || verifying
  const statusText =
    modelStatus === 'error'
      ? 'Could not load the face model. Check your internet connection and reload.'
      : modelStatus === 'loading'
        ? 'Loading face model…'
        : cameraStatus === 'ready'
          ? hint || 'Press start, then follow the on-screen steps — blink and turn your head.'
          : cameraStatus === 'requesting'
            ? 'Requesting camera permission…'
            : cameraStatus === 'denied'
              ? 'Camera permission denied. Enable it in your browser settings.'
              : cameraError || 'Camera not ready.'

  const canStart = cameraStatus === 'ready' && modelStatus === 'ready' && !busy
  const currentStep = steps[stepIndex]
  const showMeter = currentStep?.key === 'turn' || currentStep?.key === 'mouth' || currentStep?.key === 'smile'

  return (
    <div className="cameraCard">
      <div className="cardHeader">
        <div>
          <div className="cardLabel">Live face check</div>
          <div className="hint">{statusText}</div>
        </div>
        <button className="btn btnPrimary" disabled={!canStart} onClick={start}>
          <ScanFace size={16} /> {verifying ? 'Verifying…' : running ? 'Scanning…' : cta}
        </button>
      </div>

      <div className="scanStage">
        <video ref={videoRef} className="cameraPreview cameraMirror" playsInline autoPlay muted />

        {running && (
          <div className="scanOverlay">
            <ol className="scanSteps">
              {steps.map((s, i) => (
                <li
                  key={`${s.key}-${i}`}
                  className={`scanStep${i < stepIndex ? ' isDone' : ''}${i === stepIndex ? ' isActive' : ''}`}
                >
                  <span className="scanStepDot">{i < stepIndex ? <Check size={13} /> : i + 1}</span>
                  <span>{s.label}</span>
                </li>
              ))}
            </ol>

            <div className="scanBlink">
              {liveHint || currentStep?.help || 'Follow the steps'}
            </div>

            {currentStep?.key === 'blink' && (
              <div className="scanCounter">{blinkCount} / {currentStep.need} blinks</div>
            )}
            {showMeter && (
              <div className="scanProgress">
                <div className="scanProgressFill" style={{ width: `${Math.round(turnProgress * 100)}%` }} />
              </div>
            )}
          </div>
        )}

        {verifying && (
          <div className="scanOverlay scanOverlayCenter">
            <div className="scanBlink">🔎 Matching your face…</div>
          </div>
        )}
      </div>

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  )
}
