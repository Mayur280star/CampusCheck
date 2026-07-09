import React, { useState } from 'react'

import { AdminLeafletAreasMap } from '../components/common/AdminLeafletAreasMap'

export function SettingsPage() {
  const [tab] = useState('areas')

  return (
    <div className="settingsGrid">
      <section className="card" style={{ gridColumn: '1 / -1' }}>
        <div className="cardHeader" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="sectionLabel">Attendance Areas</div>
            <div className="hint">Draw geofences by using the rectangle tool on the map.</div>
          </div>
        </div>

        <div className="cardBody" style={{ paddingTop: 12 }}>
          <AdminLeafletAreasMap />
        </div>
      </section>
    </div>
  )
}

