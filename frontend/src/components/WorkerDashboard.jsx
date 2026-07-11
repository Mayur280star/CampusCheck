import React, { useState } from 'react'

function StatTilesRow({ tiles }) {
  return (
    <div className="statsGrid compactStats">
      {(tiles || []).slice(0, 5).map((tile) => (
        <div key={tile.label} className="statCard">
          <div className="cardLabel">{tile.label}</div>
          <div className="cardValue">{tile.value}</div>
        </div>
      ))}
    </div>
  )
}

export function WorkerDashboard({ workerId }) {
  const [workerName, setWorkerName] = useState('-')
  const [geoStatus, setGeoStatus] = useState('idle')
  const [matchedArea, setMatchedArea] = useState(null)

  React.useEffect(() => {
    async function loadName() {
      try {
        const res = await fetch(`http://127.0.0.1:8000/api/worker/me?worker_id=${encodeURIComponent(workerId)}`)
        const data = await res.json()
        if (data?.ok && data?.worker?.name) setWorkerName(data.worker.name)
      } catch {
        // Keep the placeholder when the optional profile request is unavailable.
      }
    }

    if (workerId) loadName()
  }, [workerId])

  const canAct = geoStatus === 'granted'

  return (
    <div className="page dashboardPage">
      <section className="hero workerHero">
        <div>
          <div className="eyebrow">Teacher dashboard</div>
          <h1 className="heroTitle">Welcome, {workerName}</h1>
          <p className="heroSubtitle">Check your location status and complete attendance actions from a focused workspace.</p>
        </div>
        <div className="heroBadge">Ready for check-in</div>
      </section>

      <div className="sectionStack">
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Current status</div>
              <div className="hint">Not checked in right now.</div>
            </div>
            <span className="pill pillNeutral">{workerId ? `Worker ID: ${workerId}` : 'Worker ID: -'}</span>
          </div>
        </section>

        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Location verification</div>
              <div className="hint">Confirm that you are inside an approved attendance area before checking in or out.</div>
            </div>
            <div className="buttonGroup">
              <button
                className="btn btnSecondary"
                onClick={() => {
                  setGeoStatus('denied')
                  setMatchedArea(null)
                }}
                disabled={geoStatus === 'denied'}
              >
                Deny Location
              </button>
              <button
                className="btn btnPrimary"
                onClick={() => {
                  setGeoStatus('granted')
                  setMatchedArea('Primary Wing')
                }}
                disabled={geoStatus === 'granted'}
              >
                Allow Location
              </button>
            </div>
          </div>

          {geoStatus === 'denied' && <div className="statusMessage status-danger">Location access is required to check in or out.</div>}
          {geoStatus === 'granted' && <div className="statusMessage status-success">Location verified inside {matchedArea}.</div>}
        </section>

        <StatTilesRow
          tiles={[
            { label: 'Can Act', value: canAct ? 'Yes' : 'No' },
            { label: 'Area', value: matchedArea || '-' },
          ]}
        />

        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Attendance action</div>
              <div className="hint">Buttons unlock after location verification.</div>
            </div>
            <div className="buttonGroup">
              <button className="btn btnSecondary" disabled={!canAct} onClick={() => alert('Check OUT (placeholder UI)')}>
                Check Out
              </button>
              <button className="btn btnPrimary" disabled={!canAct} onClick={() => alert('Check IN (placeholder UI)')}>
                Check In
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
