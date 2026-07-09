import React, { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet-draw/dist/leaflet.draw.css'
import 'leaflet-draw'

import { api } from '../../apiClient'

const DEFAULT_CENTER = [20.5937, 78.9629] // India-ish

function toRectBoundsFromLatLngs(latLngs) {
  // Leaflet.draw rectangle returns polygon-like latLngs; we convert to min/max.
  const points = (latLngs && latLngs[0]) || []
  if (!points.length) return null

  const lats = points.map((p) => p.lat)
  const lngs = points.map((p) => p.lng)

  const min_lat = Math.min(...lats)
  const max_lat = Math.max(...lats)
  const min_lon = Math.min(...lngs)
  const max_lon = Math.max(...lngs)

  return { min_lat, max_lat, min_lon, max_lon }
}

export function AdminLeafletAreasMap() {
  const mapElRef = useRef(null)
  const mapRef = useRef(null)
  const featureGroupRef = useRef(null)
  const drawControlRef = useRef(null)
  const drawnRectRef = useRef(null)

  const [areas, setAreas] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedBounds, setSelectedBounds] = useState(null)
  const [areaName, setAreaName] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await api.attendanceAreas()
        if (cancelled) return
        if (!res?.ok) throw new Error(res?.error || 'Failed to load attendance areas')
        setAreas(Array.isArray(res?.areas) ? res.areas : [])
      } catch (e) {
        if (cancelled) return
        setError(e?.message || 'Failed to load attendance areas')
        setAreas([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  const centerZoom = useMemo(() => {
    if (!areas.length) return { center: DEFAULT_CENTER, zoom: 5 }

    const center = [
      areas.reduce((s, a) => s + (a.min_lat + a.max_lat) / 2, 0) / areas.length,
      areas.reduce((s, a) => s + (a.min_lon + a.max_lon) / areas.length, 0) / areas.length,
    ]
    return { center, zoom: 17 }
  }, [areas])

  useEffect(() => {
    if (!mapElRef.current) return
    if (mapRef.current) return

    const map = L.map(mapElRef.current).setView(centerZoom.center, centerZoom.zoom)

    mapRef.current = map

    // Base tiles
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    const featureGroup = new L.FeatureGroup()
    featureGroupRef.current = featureGroup
    featureGroup.addTo(map)

    // Draw rectangle only
    const drawnItems = new L.FeatureGroup()
    map.addLayer(drawnItems)

    drawControlRef.current = new L.Control.Draw({
      draw: {
        polygon: false,
        polyline: false,
        circle: false,
        circlemarker: false,
        marker: false,
        rectangle: {
          shapeOptions: {
            color: '#3b82f6',
            weight: 2,
            fillOpacity: 0.12,
          },
        },
      },
      edit: {
        featureGroup,
        edit: false,
        remove: false,
      },
    })


    map.addControl(drawControlRef.current)

    const onCreated = (e) => {
      // Only one rectangle at a time.
      drawnRectRef.current = e.layer

      drawnItems.clearLayers()
      drawnItems.addLayer(e.layer)

      const bounds = e.layer.getBounds()
      setSelectedBounds({
        min_lat: bounds.getSouth(),
        max_lat: bounds.getNorth(),
        min_lon: bounds.getWest(),
        max_lon: bounds.getEast(),
      })

      setAreaName('')
    }

    map.on(L.Draw.Event.CREATED, onCreated)

    return () => {
      map.off(L.Draw.Event.CREATED, onCreated)
      map.remove()
      mapRef.current = null
    }
  }, [centerZoom.center, centerZoom.zoom])

  // Render existing rectangles
  useEffect(() => {
    const map = mapRef.current
    const fg = featureGroupRef.current
    if (!map || !fg) return

    fg.clearLayers()

    areas.forEach((a) => {
      const rect = L.rectangle(
        [
          [a.min_lat, a.min_lon],
          [a.max_lat, a.max_lon],
        ],
        {
          color: '#2563eb',
          weight: 2,
          fillOpacity: 0.12,
        }
      )

      rect.bindTooltip(a.name || 'Unnamed', { direction: 'top', sticky: true })
      fg.addLayer(rect)
    })
  }, [areas])

  async function handleSave() {
    if (!selectedBounds) return
    if (!areaName.trim()) {
      alert('Please enter a name for this attendance area.')
      return
    }

    const payload = {
      name: areaName.trim(),
      min_lat: selectedBounds.min_lat,
      max_lat: selectedBounds.max_lat,
      min_lon: selectedBounds.min_lon,
      max_lon: selectedBounds.max_lon,
    }

    try {
      const res = await api.createAttendanceArea(payload)
      if (!res?.ok) throw new Error(res?.error || 'Failed to save area')

      // refresh
      const res2 = await api.attendanceAreas()
      setAreas(Array.isArray(res2?.areas) ? res2.areas : [])

      // clear selection
      setSelectedBounds(null)
      setAreaName('')

      // Remove drawn rectangle layer (so user can draw next)
      const map = mapRef.current
      if (map && drawnRectRef.current) {
        const layer = drawnRectRef.current
        try {
          map.removeLayer(layer)
        } catch {
          // ignore
        }
      }
      drawnRectRef.current = null
      if (mapRef.current) {
        // Force draw group reset by reloading would be safer, but keep it simple.
      }
    } catch (e) {
      alert(e?.message || 'Failed to save area')
    }
  }

  async function handleDelete(areaId) {
    const ok = confirm('Delete this attendance area?')
    if (!ok) return

    try {
      const res = await api.deleteAttendanceArea(areaId)
      if (!res?.ok) throw new Error(res?.error || 'Failed to delete area')

      const res2 = await api.attendanceAreas()
      setAreas(Array.isArray(res2?.areas) ? res2.areas : [])

      setSelectedBounds(null)
      setAreaName('')
    } catch (e) {
      alert(e?.message || 'Failed to delete area')
    }
  }

  return (
    <div>
      {error && <div className="statusMessage" style={{ color: 'crimson', marginBottom: 12 }}>{error}</div>}

      <div style={{ display: 'flex', gap: 14, alignItems: 'stretch' }}>
        <div style={{ flex: 1, minWidth: 420 }}>
          <div className="sectionLabel" style={{ marginBottom: 8 }}>Attendance Areas</div>
          <div className="hint" style={{ marginBottom: 10 }}>
            Use the rectangle tool (top-right of the map) to draw a box over a school building, name it, and save.
          </div>
          <div
            ref={mapElRef}
            style={{ width: '100%', height: 450, borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.15)' }}
          />
        </div>

        <div style={{ width: 360, maxWidth: '40vw' }}>
          <div className="cardHeader" style={{ padding: 0 }}>
            <div>
              <div className="sectionLabel">Areas</div>
              <div className="hint">Create multiple buildings/campuses.</div>
            </div>
          </div>

          <div style={{ marginTop: 12, marginBottom: 10 }}>
            {loading ? (
              <div className="tablePlaceholder">Loading...</div>
            ) : areas.length === 0 ? (
              <div className="tablePlaceholder">No areas configured yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {areas.map((a) => (
                  <div key={a.id} style={{ border: '1px solid rgba(255,255,255,0.15)', borderRadius: 10, padding: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{a.name}</div>
                        <div style={{ opacity: 0.8, fontSize: 12 }}>
                          [{a.min_lat.toFixed(4)}, {a.max_lat.toFixed(4)}] / [{a.min_lon.toFixed(4)}, {a.max_lon.toFixed(4)}]
                        </div>
                      </div>
                      <button className="btn btn-secondary" onClick={() => handleDelete(a.id)} style={{ whiteSpace: 'nowrap' }}>
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ marginTop: 16, borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: 14 }}>
            <div className="sectionLabel">New area</div>
            <div className="hint">After drawing, enter a name and save.</div>

            <div style={{ marginTop: 10 }}>
              <label className="field" style={{ margin: 0 }}>
                <span className="fieldLabel">Name</span>
                <input
                  className="input"
                  value={areaName}
                  onChange={(e) => setAreaName(e.target.value)}
                  placeholder="e.g. Primary Wing"
                  disabled={!selectedBounds}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              <button className="btn btnPrimary" disabled={!selectedBounds} onClick={handleSave}>
                Save This Area
              </button>
              <button
                className="btn btn-secondary"
                disabled={!selectedBounds}
                onClick={() => {
                  setSelectedBounds(null)
                  setAreaName('')
                  try {
                    if (mapRef.current && drawnRectRef.current) mapRef.current.removeLayer(drawnRectRef.current)
                  } catch {}
                  drawnRectRef.current = null
                }}
              >
                Cancel
              </button>
            </div>

            {selectedBounds && (
              <div className="hint" style={{ marginTop: 10 }}>
                Drawn: [{selectedBounds.min_lat.toFixed(5)}, {selectedBounds.max_lat.toFixed(5)}] / [{selectedBounds.min_lon.toFixed(5)}, {selectedBounds.max_lon.toFixed(5)}]
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

