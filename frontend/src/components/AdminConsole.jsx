import React, { useState } from 'react'

import { AdminLeafletAreasMap } from './common/AdminLeafletAreasMap'

function PageNav({ page, onChange }) {
  const items = [
    { key: 'overview', label: 'Overview' },
    { key: 'workers', label: 'Workers' },
    { key: 'records', label: 'Attendance Records' },
    { key: 'settings', label: 'Settings' },
  ]

  return (
    <div className="pageNav">
      {items.map((item) => (
        <button
          key={item.key}
          className={page === item.key ? 'pageNavButton pageNavButtonActive' : 'pageNavButton'}
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

function StatTile({ label, value }) {
  return (
    <div className="statCard">
      <div className="cardLabel">{label}</div>
      <div className="cardValue">{value}</div>
    </div>
  )
}

export function AdminConsole() {
  const [page, setPage] = useState('overview')
  const title = page === 'overview' ? 'Overview' : page === 'workers' ? 'Workers' : page === 'records' ? 'Attendance Records' : 'Settings'

  return (
    <div className="page dashboardPage">
      <section className="hero adminHero">
        <div>
          <div className="eyebrow">Admin workspace</div>
          <h1 className="heroTitle">{title}</h1>
          <p className="heroSubtitle">Monitor attendance operations, review records, and manage campus settings from one organized console.</p>
        </div>
        <div className="heroBadge">CampusCheck</div>
      </section>

      <PageNav page={page} onChange={setPage} />

      {page === 'overview' && (
        <div className="sectionStack">
          <section className="card">
            <div className="cardHeader">
              <div>
                <div className="sectionLabel">Today at a glance</div>
                <div className="hint">Live values can be connected to your existing attendance endpoints.</div>
              </div>
            </div>
            <div className="statsGrid">
              <StatTile label="Total Teachers" value="-" />
              <StatTile label="Present Today" value="-" />
              <StatTile label="Absent Today" value="-" />
              <StatTile label="Late Today" value="-" />
              <StatTile label="Checked In Now" value="-" />
            </div>
          </section>

          <section className="card">
            <div className="cardHeader">
              <div>
                <div className="sectionLabel">Open attendance sessions</div>
                <div className="hint">Review active sessions and close one manually when required.</div>
              </div>
              <button className="btn btnSecondary" onClick={() => alert('Force Check-Out (placeholder)')}>
                Force Check-Out
              </button>
            </div>
          </section>
        </div>
      )}

      {page === 'workers' && (
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Workers</div>
              <div className="hint">Worker list, date filters, and hourly-rate editing belong here.</div>
            </div>
            <button className="btn btnPrimary" onClick={() => alert('Save hourly rate (placeholder)')}>
              Save Hourly Rate
            </button>
          </div>
        </section>
      )}

      {page === 'records' && (
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Attendance records</div>
              <div className="hint">Expandable worker logs and CSV exports are grouped in this workspace.</div>
            </div>
            <div className="buttonGroup">
              <button className="btn btnSecondary" onClick={() => alert('Download Summary CSV (placeholder)')}>
                Summary CSV
              </button>
              <button className="btn btnPrimary" onClick={() => alert('Download Detailed CSV (placeholder)')}>
                Detailed CSV
              </button>
            </div>
          </div>
        </section>
      )}

      {page === 'settings' && (
        <section className="card">
          <div className="cardHeader">
            <div>
              <div className="sectionLabel">Settings</div>
              <div className="hint">Attendance areas (geofences) and late check-in cutoff controls.</div>
            </div>
          </div>

          <div className="cardBody" style={{ paddingTop: 12 }}>
            <AdminLeafletAreasMap />
          </div>
        </section>
      )}
    </div>
  )
}

