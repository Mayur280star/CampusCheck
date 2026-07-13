import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { api } from '../apiClient'
import { LiveFaceScan } from './common/LiveFaceScan'

// Mirrors the backend geofence check (src/geo.py is_within_area). Areas may be
// stored as a polygon ([[lat, lon], ...]) — what the live DB holds — or as a
// legacy lat/lon bounding box. Support both so the gate matches the server.
function pointInPolygon(lat, lon, polygon) {
  const pts = (polygon || []).filter((p) => p && p.length >= 2)
  if (pts.length < 3) return false

  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [yi, xi] = pts[i]
    const [yj, xj] = pts[j]
    const intersects =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi
    if (intersects) inside = !inside
  }
  return inside
}

// Reject fixes less precise than this (metres) — mirrors the server threshold.
const MAX_ACCURACY_M = 100
// Stop refining early once the fix is at least this precise (metres).
const GOOD_ACCURACY_M = 25
// Keep refining the GPS fix up to this long, then keep the best one obtained.
const MAX_WATCH_MS = 20000

function isWithinArea(lat, lon, area) {
  if (!area) return false
  if (area.polygon) return pointInPolygon(lat, lon, area.polygon)
  if (area.min_lat != null) {
    return (
      area.min_lat <= lat &&
      lat <= area.max_lat &&
      area.min_lon <= lon &&
      lon <= area.max_lon
    )
  }
  return false
}

export function WorkerDashboard({ workerId }) {
  const [worker, setWorker] = useState(null)
  const [status, setStatus] = useState(null)
  const [areas, setAreas] = useState([])
  const [areasLoaded, setAreasLoaded] = useState(false)

  const [geoState, setGeoState] = useState('idle') // idle | locating | granted | denied | unsupported
  const [coords, setCoords] = useState(null) // { lat, lon, accuracy }
  const [geoError, setGeoError] = useState('')
  const watchIdRef = useRef(null)
  const watchTimerRef = useRef(null)
  const bestAccRef = useRef(Infinity) // most precise accuracy (m) seen this attempt

  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null) // { type, text }

  const refreshStatus = useCallback(async () => {
    if (!workerId) return
    try {
      const res = await api.workerTodayStatus(workerId)
      if (res?.ok) setStatus(res.status)
    } catch {
      // A transient status refresh failure shouldn't wipe the screen.
    }
  }, [workerId])

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!workerId) return

      try {
        const me = await api.workerMe(workerId)
        if (!cancelled && me?.ok) setWorker(me.worker)
      } catch {
        // Name falls back to a placeholder below.
      }

      try {
        const st = await api.workerTodayStatus(workerId)
        if (!cancelled && st?.ok) setStatus(st.status)
      } catch {
        // Status banner degrades gracefully.
      }

      try {
        const ar = await api.workerAttendanceAreas()
        if (!cancelled && ar?.ok) setAreas(ar.areas || [])
      } catch {
        // No areas -> open check-in.
      } finally {
        if (!cancelled) setAreasLoaded(true)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [workerId])

  const stopWatching = useCallback(() => {
    if (watchIdRef.current != null && navigator?.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current)
    }
    watchIdRef.current = null
    if (watchTimerRef.current) {
      clearTimeout(watchTimerRef.current)
      watchTimerRef.current = null
    }
  }, [])

  const requestLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState('unsupported')
      return
    }

    stopWatching()
    bestAccRef.current = Infinity
    setGeoState('locating')
    setGeoError('')

    // Use watchPosition, not a one-shot getCurrentPosition: the first fix a
    // device returns is usually a coarse WiFi/cell estimate (hundreds of metres)
    // that then refines to a precise GPS fix over a few seconds. We keep the most
    // precise fix seen, update the UI live as it tightens, and stop early once
    // it's good enough — giving the true device location instead of the first,
    // rough guess.
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const acc = pos.coords.accuracy ?? Infinity
        if (acc <= bestAccRef.current) {
          bestAccRef.current = acc
          setCoords({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          })
          setGeoState('granted')
        }
        if (acc <= GOOD_ACCURACY_M) stopWatching() // precise enough — done
      },
      (err) => {
        // Once we already have a usable fix, ignore transient watch errors.
        if (bestAccRef.current === Infinity) {
          stopWatching()
          setGeoState('denied')
          setGeoError(err?.message || 'Location unavailable')
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )

    // Budget cap: stop refining after a while and keep the best fix obtained.
    watchTimerRef.current = setTimeout(() => {
      stopWatching()
      if (bestAccRef.current === Infinity) {
        setGeoState((s) => (s === 'locating' ? 'denied' : s))
        setGeoError(
          (e) => e || 'Could not get a precise location in time. Move near a window or go outside, then retry.',
        )
      }
    }, MAX_WATCH_MS)
  }, [stopWatching])

  // Cancel any active geolocation watch when the dashboard unmounts.
  useEffect(() => stopWatching, [stopWatching])

  // Kick off location capture automatically once we know a geofence applies.
  useEffect(() => {
    if (areasLoaded && areas.length > 0 && geoState === 'idle') {
      requestLocation()
    }
  }, [areasLoaded, areas.length, geoState, requestLocation])

  const matchedArea = useMemo(() => {
    if (!coords || areas.length === 0) return null
    return areas.find((a) => isWithinArea(coords.lat, coords.lon, a)) || null
  }, [coords, areas])

  const geofenceRequired = areas.length > 0
  // A low-confidence fix (coarse WiFi/IP location) can't prove you're inside.
  const accuracyOk = !coords || coords.accuracy == null || coords.accuracy <= MAX_ACCURACY_M
  const insideArea = !geofenceRequired || (geoState === 'granted' && !!matchedArea && accuracyOk)
  const checkedIn = !!status?.checked_in

  const [verifyOpen, setVerifyOpen] = useState(false)

  const canCheckIn = !busy && insideArea && !checkedIn
  const canCheckOut = !busy && checkedIn

  async function doCheckIn(ticket) {
    setBusy(true)
    setFeedback(null)
    try {
      const res = await api.workerCheckIn(workerId, matchedArea?.name, coords, ticket)
      if (res?.status) {
        setFeedback({ type: 'success', text: res.msg || 'Checked in.' })
        await refreshStatus()
      } else {
        setFeedback({ type: 'danger', text: res?.msg || 'Check-in failed.' })
      }
    } catch (e) {
      setFeedback({ type: 'danger', text: e.message })
    } finally {
      setBusy(false)
    }
  }

  // Called after the live liveness + identity scan passes for the current teacher.
  // The scan returns a short-lived server ticket proving the face was matched —
  // check-in requires it, so attendance can't be marked without a real face.
  async function handleVerified(res) {
    setVerifyOpen(false)
    if (!res?.ok) {
      setFeedback({ type: 'danger', text: res?.error || 'Face verification failed.' })
      return
    }
    if (!res?.ticket) {
      setFeedback({ type: 'danger', text: 'Verification incomplete — please scan again.' })
      return
    }
    await doCheckIn(res.ticket)
  }

  async function doCheckOut() {
    setBusy(true)
    setFeedback(null)
    try {
      const res = await api.workerCheckOut(workerId)
      if (res?.status) {
        setFeedback({ type: 'success', text: res.msg || 'Checked out.' })
        await refreshStatus()
      } else {
        setFeedback({ type: 'danger', text: res?.msg || 'Check-out failed.' })
      }
    } catch (e) {
      setFeedback({ type: 'danger', text: e.message })
    } finally {
      setBusy(false)
    }
  }

  const workerName = worker?.name || '—'

  return (
    <div className="page dashboardPage">
      <section className="hero workerHero">
        <div>
          <div className="eyebrow">Teacher workspace</div>
          <h1 className="heroTitle">Welcome, {workerName}</h1>
          <p className="heroSubtitle">
            Confirm you&apos;re on campus, then check in or out. Your location is verified against the
            approved attendance areas your admin has set.
          </p>
        </div>
        <span className={`heroBadge ${checkedIn ? 'badgeLive' : ''}`}>
          <span className={`liveDot ${checkedIn ? 'liveDotOn' : ''}`} />
          {checkedIn ? 'Checked in' : 'Not checked in'}
        </span>
      </section>

      {/* ---- Today status ---- */}
      <section className="card statusCard">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Today&apos;s status</div>
            <div className="hint">
              {checkedIn
                ? `You're checked in since ${status?.since}.`
                : status?.sessions_today > 0
                  ? `Not checked in right now — ${status.sessions_today} session(s) · ${status.hours_today} h logged today.`
                  : 'You haven’t checked in yet today.'}
            </div>
          </div>
          <span className="pill pillNeutral">
            <Clock size={14} />
            {checkedIn ? `Since ${status?.since}` : 'Idle'}
          </span>
        </div>
      </section>

      {/* ---- Location verification ---- */}
      <section className="card locPanel">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Location verification</div>
            <div className="hint">
              {geofenceRequired
                ? 'You must be inside an approved attendance area to check in.'
                : 'No attendance area has been configured — location isn’t required right now.'}
            </div>
          </div>
          {(geoState === 'granted' || geoState === 'denied') && geofenceRequired && (
            <button className="btn btnSecondary btnSmall" onClick={requestLocation} disabled={busy}>
              <RefreshCw size={15} /> Refresh
            </button>
          )}
        </div>

        <LocationState
          geofenceRequired={geofenceRequired}
          geoState={geoState}
          geoError={geoError}
          coords={coords}
          matchedArea={matchedArea}
          accuracyOk={accuracyOk}
          onRetry={requestLocation}
        />
      </section>

      {/* ---- Attendance action ---- */}
      <section className="card">
        <div className="cardHeader">
          <div>
            <div className="sectionLabel">Attendance action</div>
            <div className="hint">
              {checkedIn
                ? 'You have an open session. Check out when you leave.'
                : insideArea
                  ? 'You’re good to go — check in to start your session.'
                  : 'Check-in unlocks once your location is verified inside an area.'}
            </div>
          </div>
        </div>

        {feedback && <div className={`statusMessage status-${feedback.type}`}>{feedback.text}</div>}

        {verifyOpen ? (
          <div className="verifyPanel">
            <div className="hint verifyHint">Confirm it&apos;s you — press Scan and blink to check in.</div>
            <LiveFaceScan workerId={workerId} onResult={handleVerified} cta="Scan & check in" />
            <div className="formActions">
              <button className="btn btnSecondary" onClick={() => setVerifyOpen(false)} disabled={busy}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="bigActions">
            <button
              className="checkBtn checkInBtn"
              onClick={() => {
                setFeedback(null)
                setVerifyOpen(true)
              }}
              disabled={!canCheckIn}
            >
              <LogIn size={20} />
              <span>Check In</span>
            </button>
            <button className="checkBtn checkOutBtn" onClick={doCheckOut} disabled={!canCheckOut}>
              <LogOut size={20} />
              <span>Check Out</span>
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function LocationState({ geofenceRequired, geoState, geoError, coords, matchedArea, accuracyOk, onRetry }) {
  if (!geofenceRequired) {
    return (
      <div className="locState locNeutral">
        <div className="locIcon">
          <MapPin size={22} />
        </div>
        <div>
          <div className="locTitle">Open check-in</div>
          <div className="hint">Your admin hasn&apos;t drawn any attendance areas yet.</div>
        </div>
      </div>
    )
  }

  if (geoState === 'unsupported') {
    return (
      <div className="locState locDanger">
        <div className="locIcon">
          <ShieldAlert size={22} />
        </div>
        <div>
          <div className="locTitle">Location not supported</div>
          <div className="hint">This browser can&apos;t access location. Try a modern mobile browser.</div>
        </div>
      </div>
    )
  }

  if (geoState === 'idle' || geoState === 'locating') {
    return (
      <div className="locState locLocating">
        <div className="locRadar">
          <Navigation size={22} />
        </div>
        <div>
          <div className="locTitle">Pinpointing your location…</div>
          <div className="hint">If your browser asks for location access, tap Allow.</div>
        </div>
      </div>
    )
  }

  if (geoState === 'denied') {
    return (
      <div className="locState locDanger">
        <div className="locIcon">
          <ShieldAlert size={22} />
        </div>
        <div>
          <div className="locTitle">We couldn&apos;t get your location</div>
          <div className="hint">
            Turn on location for this site in your browser settings, then retry.
            {geoError ? ` (${geoError})` : ''}
          </div>
          <button className="btn btnSecondary btnSmall locRetry" onClick={onRetry}>
            <RefreshCw size={15} /> Retry
          </button>
        </div>
      </div>
    )
  }

  // granted
  if (!accuracyOk) {
    return (
      <div className="locState locWarning">
        <div className="locIcon">
          <AlertTriangle size={22} />
        </div>
        <div className="locBody">
          <div className="locTitle">Location too imprecise</div>
          <div className="hint">
            Your position is only accurate to ±{Math.round(coords?.accuracy)} m — too coarse to confirm you&apos;re on
            campus. Use a phone with GPS/location on, then refresh.
          </div>
          <button className="btn btnSecondary btnSmall locRetry" onClick={onRetry}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>
    )
  }

  const inside = !!matchedArea
  return (
    <div className={`locState ${inside ? 'locSuccess' : 'locWarning'}`}>
      <div className="locIcon">
        {inside ? <ShieldCheck size={22} /> : <AlertTriangle size={22} />}
      </div>
      <div className="locBody">
        <div className="locTitle">
          {inside ? 'Location verified' : 'Outside approved areas'}
        </div>
        {inside ? (
          <div className="areaChip">
            <MapPin size={14} /> {matchedArea.name}
          </div>
        ) : (
          <div className="hint">Move inside one of the approved attendance areas and refresh.</div>
        )}
        {coords && (
          <div className="coordGrid">
            <div>
              <span>Latitude</span>
              <strong>{coords.lat.toFixed(6)}</strong>
            </div>
            <div>
              <span>Longitude</span>
              <strong>{coords.lon.toFixed(6)}</strong>
            </div>
            <div>
              <span>Accuracy</span>
              <strong>
                <LocateFixed size={13} /> ±{Math.round(coords.accuracy)} m
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
