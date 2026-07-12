import React, { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet-draw/dist/leaflet.draw.css'
import 'leaflet-draw'

import { api } from '../../apiClient'

const DEFAULT_CENTER = [20.5937, 78.9629] // India-ish

// Areas are stored as polygons ([[lat, lon], ...]). Older rows may still be
// lat/lon boxes — support both so the map never crashes on legacy data.
function areaToLatLngs(area) {
  if (Array.isArray(area?.polygon) && area.polygon.length >= 3) {
    return area.polygon.map((p) => [p[0], p[1]])
  }
  if (area?.min_lat != null) {
    return [
      [area.min_lat, area.min_lon],
      [area.min_lat, area.max_lon],
      [area.max_lat, area.max_lon],
      [area.max_lat, area.min_lon],
    ]
  }
  return []
}

function areaCentroid(area) {
  const pts = areaToLatLngs(area)
  if (!pts.length) return null
  const lat = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const lon = pts.reduce((s, p) => s + p[1], 0) / pts.length
  return [lat, lon]
}

export function AdminLeafletAreasMap() {
  const mapElRef = useRef(null)
  const mapRef = useRef(null)
  const areasLayerRef = useRef(null)
  const drawnLayerRef = useRef(null)
  const drawnItemsRef = useRef(null)
  const locateDotRef = useRef(null)
  const locateCircleRef = useRef(null)

  const [areas, setAreas] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedPolygon, setSelectedPolygon] = useState(null) // [[lat, lon], ...]
  const [areaName, setAreaName] = useState('')
  const [saving, setSaving] = useState(false)

  async function reloadAreas() {
    const res = await api.attendanceAreas()
    setAreas(Array.isArray(res?.areas) ? res.areas : [])
  }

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
        if (!cancelled) {
          setError(e?.message || 'Failed to load attendance areas')
          setAreas([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  const initialView = useMemo(() => {
    const centroids = areas.map(areaCentroid).filter(Boolean)
    if (!centroids.length) return { center: DEFAULT_CENTER, zoom: 5 }
    const center = [
      centroids.reduce((s, c) => s + c[0], 0) / centroids.length,
      centroids.reduce((s, c) => s + c[1], 0) / centroids.length,
    ]
    return { center, zoom: 17 }
  }, [areas])

  // Build the map once.
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return

    const map = L.map(mapElRef.current).setView(initialView.center, initialView.zoom)
    mapRef.current = map

    // Base layers: Streets, Satellite, and Hybrid (satellite + place labels).
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    })
    const satelliteTiles = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Tiles &copy; Esri', maxZoom: 19 },
    )
    const placeLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 },
    )
    const satellite = L.layerGroup([satelliteTiles])
    const hybrid = L.layerGroup([satelliteTiles, placeLabels])

    streets.addTo(map) // default
    L.control.layers(
      { Streets: streets, Satellite: satellite, Hybrid: hybrid },
      {},
      { position: 'topright', collapsed: false },
    ).addTo(map)
    L.control.scale({ imperial: false }).addTo(map)

    // Google-Maps-style "blue dot" + accuracy circle when locating.
    map.on('locationfound', (e) => {
      const radius = e.accuracy ? e.accuracy / 2 : 20
      if (locateDotRef.current) {
        locateDotRef.current.setLatLng(e.latlng)
      } else {
        locateDotRef.current = L.circleMarker(e.latlng, {
          radius: 6,
          color: '#ffffff',
          weight: 2,
          fillColor: '#1a73e8',
          fillOpacity: 1,
        }).addTo(map)
      }
      if (locateCircleRef.current) {
        locateCircleRef.current.setLatLng(e.latlng)
        locateCircleRef.current.setRadius(radius)
      } else {
        locateCircleRef.current = L.circle(e.latlng, {
          radius,
          color: '#1a73e8',
          weight: 1,
          fillColor: '#1a73e8',
          fillOpacity: 0.12,
        }).addTo(map)
      }
    })
    map.on('locationerror', () => {
      setError('Could not get your location — pan the map manually instead.')
    })

    const areasLayer = new L.FeatureGroup().addTo(map)
    areasLayerRef.current = areasLayer

    const drawnItems = new L.FeatureGroup().addTo(map)
    drawnItemsRef.current = drawnItems

    const drawControl = new L.Control.Draw({
      draw: {
        polyline: false,
        circle: false,
        circlemarker: false,
        marker: false,
        rectangle: { shapeOptions: { color: '#1f9d67', weight: 2, fillOpacity: 0.12 } },
        polygon: { shapeOptions: { color: '#1f9d67', weight: 2, fillOpacity: 0.12 }, allowIntersection: false },
      },
      edit: { featureGroup: drawnItems, edit: false, remove: false },
    })
    map.addControl(drawControl)

    const onCreated = (e) => {
      drawnItems.clearLayers()
      drawnItems.addLayer(e.layer)
      drawnLayerRef.current = e.layer

      const ring = e.layer.getLatLngs()?.[0] || []
      setSelectedPolygon(ring.map((p) => [p.lat, p.lng]))
      setAreaName('')
    }
    map.on(L.Draw.Event.CREATED, onCreated)

    return () => {
      map.off(L.Draw.Event.CREATED, onCreated)
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Re-center when areas first load.
  useEffect(() => {
    if (mapRef.current && areas.length) {
      mapRef.current.setView(initialView.center, initialView.zoom)
    }
  }, [areas.length, initialView])

  // Draw existing areas.
  useEffect(() => {
    const layer = areasLayerRef.current
    if (!layer) return
    layer.clearLayers()

    areas.forEach((a) => {
      const pts = areaToLatLngs(a)
      if (pts.length < 3) return
      const poly = L.polygon(pts, { color: '#2f5039', weight: 2, fillOpacity: 0.14 })
      poly.bindTooltip(a.name || 'Unnamed', { direction: 'top', sticky: true })
      layer.addLayer(poly)
    })
  }, [areas])

  function clearDrawn() {
    setSelectedPolygon(null)
    setAreaName('')
    if (drawnItemsRef.current) drawnItemsRef.current.clearLayers()
    drawnLayerRef.current = null
  }

  function centerOnMe() {
    const map = mapRef.current
    if (!map) return
    setError('')
    // Fires 'locationfound' (blue dot + accuracy circle) or 'locationerror'.
    map.locate({ setView: true, maxZoom: 18, enableHighAccuracy: true })
  }

  async function handleSave() {
    if (!selectedPolygon || selectedPolygon.length < 3) return
    if (!areaName.trim()) {
      setError('Please enter a name for this attendance area.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await api.createAttendanceArea({ name: areaName.trim(), polygon: selectedPolygon })
      if (!res?.ok) throw new Error(res?.error || 'Failed to save area')
      await reloadAreas()
      clearDrawn()
    } catch (e) {
      setError(e?.message || 'Failed to save area')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(areaId) {
    if (!confirm('Delete this attendance area?')) return
    setError('')
    try {
      const res = await api.deleteAttendanceArea(areaId)
      if (!res?.ok) throw new Error(res?.error || 'Failed to delete area')
      await reloadAreas()
    } catch (e) {
      setError(e?.message || 'Failed to delete area')
    }
  }

  return (
    <div className="areasManager">
      {error && <div className="statusMessage status-danger">{error}</div>}

      <div className="areasLayout">
        <div className="areasMapCol">
          <div className="mapToolbar">
            <div className="hint">
              Use the <strong>rectangle</strong> or <strong>polygon</strong> tool (top-left) to outline a
              building, name it, and save. Switch <strong>Streets / Satellite / Hybrid</strong> from the
              top-right of the map.
            </div>
            <button className="btn btnSecondary btnSmall" onClick={centerOnMe}>
              📍 My location
            </button>
          </div>
          <div ref={mapElRef} className="areasMap" />
        </div>

        <aside className="areasSideCol">
          <div className="sectionLabel">Configured areas</div>
          <div className="hint">Check-in is allowed inside any of these.</div>

          <div className="areasList">
            {loading ? (
              <div className="tablePlaceholder">Loading…</div>
            ) : areas.length === 0 ? (
              <div className="tablePlaceholder">No areas yet — check-in is currently open to everyone.</div>
            ) : (
              areas.map((a) => {
                const c = areaCentroid(a)
                return (
                  <div key={a.id} className="areaRow">
                    <div>
                      <div className="areaRowName">{a.name}</div>
                      <div className="areaRowMeta">
                        {c ? `${c[0].toFixed(5)}, ${c[1].toFixed(5)}` : '—'} ·{' '}
                        {areaToLatLngs(a).length} pts
                      </div>
                    </div>
                    <button className="btn btn-danger btnSmall" onClick={() => handleDelete(a.id)}>
                      Delete
                    </button>
                  </div>
                )
              })
            )}
          </div>

          <div className="newAreaBox">
            <div className="sectionLabel">New area</div>
            <div className="hint">After drawing, name it and save.</div>

            <label className="field newAreaField">
              <span className="fieldLabel">Name</span>
              <input
                className="input"
                value={areaName}
                onChange={(e) => setAreaName(e.target.value)}
                placeholder="e.g. Primary Wing"
                disabled={!selectedPolygon}
              />
            </label>

            {selectedPolygon && (
              <div className="hint newAreaHint">Drawn boundary with {selectedPolygon.length} points.</div>
            )}

            <div className="buttonGroup newAreaActions">
              <button className="btn btnSecondary" disabled={!selectedPolygon || saving} onClick={clearDrawn}>
                Cancel
              </button>
              <button className="btn btnPrimary" disabled={!selectedPolygon || saving} onClick={handleSave}>
                {saving ? 'Saving…' : 'Save area'}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
