import React, { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet-draw/dist/leaflet.draw.css'
import 'leaflet-draw'

import { api } from '../../apiClient'

const DEFAULT_CENTER = [20.5937, 78.9629] // India-ish
const AREA_COLOR = '#ff2d55'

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

// Geodesic area (m²) of a [[lat, lon], ...] ring, via leaflet-draw's helper.
function polygonAreaSqm(pts) {
  if (!pts || pts.length < 3 || !L.GeometryUtil?.geodesicArea) return 0
  return L.GeometryUtil.geodesicArea(pts.map((p) => L.latLng(p[0], p[1])))
}

function formatArea(m2) {
  if (!m2 || m2 < 1) return '—'
  if (m2 >= 1_000_000) return `${(m2 / 1_000_000).toFixed(2)} km²`
  if (m2 >= 10_000) return `${(m2 / 10_000).toFixed(2)} ha`
  return `${Math.round(m2).toLocaleString()} m²`
}

export function AdminLeafletAreasMap() {
  const mapElRef = useRef(null)
  const mapRef = useRef(null)
  const areasLayerRef = useRef(null)
  const areaPolysRef = useRef({}) // area.id -> polygon layer (for focus/highlight)
  const drawnLayerRef = useRef(null)
  const drawnItemsRef = useRef(null)
  const locateDotRef = useRef(null)
  const locateCircleRef = useRef(null)
  const searchMarkerRef = useRef(null)
  const coordReadoutRef = useRef(null)
  const fsBtnRef = useRef(null)
  const areasRef = useRef([]) // latest areas, for in-map controls (avoids stale closures)
  const actionsRef = useRef({}) // latest action handlers, called by in-map controls

  const [areas, setAreas] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedPolygon, setSelectedPolygon] = useState(null) // [[lat, lon], ...]
  const [areaName, setAreaName] = useState('')
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const searchBoxRef = useRef(null)
  const reqIdRef = useRef(0) // guards against out-of-order autocomplete responses
  const skipSearchRef = useRef(false) // don't re-search right after picking a result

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

    // maxZoom 21 lets the user keep zooming past the tiles' native detail level
    // (19); maxNativeZoom on each layer makes Leaflet upscale the z19 tiles for
    // 20–21 instead of showing blank tiles, so "zoom in fully" still shows imagery.
    const map = L.map(mapElRef.current, { maxZoom: 21, zoomControl: true }).setView(
      initialView.center,
      initialView.zoom,
    )
    mapRef.current = map

    // Base layers. All free / no API key required.
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 21,
      maxNativeZoom: 19,
    })

    // Google imagery — clearest + most up to date, zooms to ~20 natively. Uses
    // Google's tile endpoint directly (no key); acceptable for an internal tool.
    // 'lyrs=s' = pure satellite, 'lyrs=y' = hybrid (imagery + roads/labels).
    const googleSat = L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: 'Imagery &copy; Google',
      maxZoom: 21,
      maxNativeZoom: 20,
    })
    const googleHybrid = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: 'Imagery &copy; Google',
      maxZoom: 21,
      maxNativeZoom: 20,
    })

    streets.addTo(map) // default
    L.control.layers(
      {
        Streets: streets,
        'Satellite (Google)': googleSat,
        'Hybrid (Google)': googleHybrid,
      },
      {},
      { position: 'topright', collapsed: false },
    ).addTo(map)
    L.control.scale({ imperial: false }).addTo(map)

    // In-map action cluster: locate / fit-all / fullscreen. Buttons call through
    // actionsRef so they always run the latest handler (fresh `areas`, etc.).
    const Cluster = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const div = L.DomUtil.create('div', 'leaflet-bar mapCluster')
        const mk = (title, html, run) => {
          const a = L.DomUtil.create('a', '', div)
          a.href = '#'
          a.title = title
          a.setAttribute('role', 'button')
          a.innerHTML = html
          L.DomEvent.on(a, 'click', L.DomEvent.stop).on(a, 'click', run)
          return a
        }
        mk('Go to my location', '📍', () => actionsRef.current.centerOnMe?.())
        mk('Fit all saved areas', '▣', () => actionsRef.current.fitAllAreas?.())
        fsBtnRef.current = mk('Toggle fullscreen', '⤢', () => actionsRef.current.toggleFullscreen?.())
        return div
      },
    })
    map.addControl(new Cluster())

    // Live cursor coordinates (bottom-left). Updated directly on the DOM node so
    // rapid mousemove doesn't trigger React re-renders.
    const Coords = L.Control.extend({
      options: { position: 'bottomleft' },
      onAdd() {
        const div = L.DomUtil.create('div', 'mapCoords')
        div.textContent = 'Move cursor over the map'
        coordReadoutRef.current = div
        return div
      },
    })
    map.addControl(new Coords())
    map.on('mousemove', (e) => {
      if (coordReadoutRef.current) {
        coordReadoutRef.current.textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`
      }
    })
    map.on('mouseout', () => {
      if (coordReadoutRef.current) coordReadoutRef.current.textContent = 'Move cursor over the map'
    })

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
      position: 'topleft',
      draw: {
        polyline: false,
        circle: false,
        circlemarker: false,
        marker: false,
        rectangle: { shapeOptions: { color: AREA_COLOR, weight: 3, fillOpacity: 0.15 } },
        polygon: {
          shapeOptions: { color: AREA_COLOR, weight: 3, fillOpacity: 0.15 },
          allowIntersection: false,
          showArea: true,
        },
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

    // Keep the map sized correctly when it enters/leaves fullscreen.
    const onFsChange = () => setTimeout(() => map.invalidateSize(), 80)
    document.addEventListener('fullscreenchange', onFsChange)

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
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

  // Keep a live ref to areas so in-map controls read fresh data.
  useEffect(() => {
    areasRef.current = areas
  }, [areas])

  // Draw existing areas.
  useEffect(() => {
    const layer = areasLayerRef.current
    if (!layer) return
    layer.clearLayers()
    areaPolysRef.current = {}

    areas.forEach((a) => {
      const pts = areaToLatLngs(a)
      if (pts.length < 3) return
      // White halo underneath + a vivid pink outline on top: stays readable on
      // both the light Streets map and the green Satellite imagery, where a
      // muted green box used to disappear entirely.
      const halo = L.polygon(pts, {
        color: '#ffffff',
        weight: 6,
        opacity: 0.9,
        fill: false,
      })
      const poly = L.polygon(pts, {
        color: AREA_COLOR,
        weight: 3,
        opacity: 1,
        fillColor: AREA_COLOR,
        fillOpacity: 0.18,
      })
      poly.bindTooltip(a.name || 'Unnamed', { direction: 'top', sticky: true })
      poly.on('click', () => focusArea(a))
      layer.addLayer(halo)
      layer.addLayer(poly)
      if (a.id != null) areaPolysRef.current[a.id] = poly
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areas])

  function clearDrawn() {
    setSelectedPolygon(null)
    setAreaName('')
    if (drawnItemsRef.current) drawnItemsRef.current.clearLayers()
    drawnLayerRef.current = null
  }

  // Re-center + zoom the map to frame a saved area, pop its name tooltip, and
  // briefly emphasize it so it's obvious which one was selected.
  function focusArea(a) {
    const map = mapRef.current
    const pts = areaToLatLngs(a)
    if (!map || pts.length < 3) return
    map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 19 })
    const poly = a.id != null ? areaPolysRef.current[a.id] : null
    if (poly) {
      poly.openTooltip()
      poly.bringToFront()
      poly.setStyle({ weight: 5, fillOpacity: 0.4 })
      setTimeout(() => poly.setStyle({ weight: 3, fillOpacity: 0.18 }), 1400)
    }
  }

  function centerOnMe() {
    const map = mapRef.current
    if (!map) return
    setError('')
    // Fires 'locationfound' (blue dot + accuracy circle) or 'locationerror'.
    map.locate({ setView: true, maxZoom: 18, enableHighAccuracy: true })
  }

  function fitAllAreas() {
    const map = mapRef.current
    const pts = (areasRef.current || []).flatMap(areaToLatLngs)
    if (!map || pts.length < 1) {
      setError('No saved areas to fit yet — draw and save one first.')
      return
    }
    map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 19 })
  }

  function toggleFullscreen() {
    const el = mapElRef.current
    if (!el) return
    if (!document.fullscreenElement) {
      el.requestFullscreen?.()
      if (fsBtnRef.current) fsBtnRef.current.innerHTML = '⤡'
    } else {
      document.exitFullscreen?.()
      if (fsBtnRef.current) fsBtnRef.current.innerHTML = '⤢'
    }
  }

  // Google-style live autocomplete over free OSM Nominatim (no key). Debounced
  // so we don't fire a request per keystroke (respects Nominatim's fair-use).
  useEffect(() => {
    const q = search.trim()
    // Skip the search that would otherwise fire right after picking a result.
    if (skipSearchRef.current) {
      skipSearchRef.current = false
      return
    }
    if (q.length < 3) {
      setSearchResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    const handle = setTimeout(() => runSearch(q), 350)
    return () => clearTimeout(handle)
  }, [search])

  // Close the results dropdown when clicking outside the search box.
  useEffect(() => {
    function onDocClick(e) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchResults([])
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  async function runSearch(q) {
    const reqId = ++reqIdRef.current
    try {
      const url =
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`
      const res = await fetch(url, { headers: { Accept: 'application/json' } })
      const data = await res.json()
      if (reqId !== reqIdRef.current) return // a newer keystroke already superseded this
      setSearchResults(Array.isArray(data) ? data : [])
      setActiveIndex(-1)
    } catch {
      if (reqId === reqIdRef.current) setSearchResults([])
    } finally {
      if (reqId === reqIdRef.current) setSearching(false)
    }
  }

  function onSearchKeyDown(e) {
    if (e.key === 'Escape') {
      setSearchResults([])
      return
    }
    if (!searchResults.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, searchResults.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      goToResult(searchResults[activeIndex >= 0 ? activeIndex : 0])
    }
  }

  function clearSearch() {
    reqIdRef.current++ // invalidate any in-flight request
    setSearch('')
    setSearchResults([])
    setActiveIndex(-1)
    setSearching(false)
  }

  function resultLabel(r) {
    const parts = (r.display_name || '').split(',').map((s) => s.trim())
    const primary = (r.name && r.name.trim()) || parts[0] || 'Unknown place'
    const secondary = parts.slice(primary === parts[0] ? 1 : 0).join(', ')
    return { primary, secondary }
  }

  function goToResult(r) {
    const map = mapRef.current
    if (!map || !r) return
    const lat = parseFloat(r.lat)
    const lon = parseFloat(r.lon)
    map.setView([lat, lon], 18)
    if (searchMarkerRef.current) {
      searchMarkerRef.current.setLatLng([lat, lon])
    } else {
      searchMarkerRef.current = L.circleMarker([lat, lon], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: '#1a73e8',
        fillOpacity: 0.95,
      }).addTo(map)
    }
    searchMarkerRef.current.bindPopup(r.display_name).openPopup()
    skipSearchRef.current = true
    setSearch(resultLabel(r).primary)
    setSearchResults([])
    setActiveIndex(-1)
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

  // Expose the freshest handlers to the in-map Leaflet controls.
  actionsRef.current = { centerOnMe, fitAllAreas, toggleFullscreen }

  return (
    <div className="areasManager">
      {error && <div className="statusMessage status-danger">{error}</div>}

      <div className="areasLayout">
        <div className="areasMapCol">
          <div className="mapToolbar">
            <div className="mapSearch" ref={searchBoxRef} role="search">
              <span className="mapSearchIcon" aria-hidden="true">
                {searching ? <span className="mapSpinner" /> : '🔍'}
              </span>
              <input
                className="mapSearchInput"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder="Search a place, campus, or address"
                aria-label="Search a place"
                autoComplete="off"
              />
              {search && (
                <button type="button" className="mapSearchClear" onClick={clearSearch} aria-label="Clear search">
                  ×
                </button>
              )}
              {searchResults.length > 0 && (
                <ul className="mapSearchResults" role="listbox">
                  {searchResults.map((r, i) => {
                    const { primary, secondary } = resultLabel(r)
                    return (
                      <li key={`${r.place_id || i}`} role="option" aria-selected={i === activeIndex}>
                        <button
                          type="button"
                          className={`mapSearchOption${i === activeIndex ? ' isActive' : ''}`}
                          onMouseEnter={() => setActiveIndex(i)}
                          onClick={() => goToResult(r)}
                        >
                          <span className="mapSearchPin" aria-hidden="true">📍</span>
                          <span className="mapSearchOptionText">
                            <span className="mapSearchPrimary">{primary}</span>
                            {secondary && <span className="mapSearchSecondary">{secondary}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>

          <div ref={mapElRef} className="areasMap" />

          <div className="hint mapCaption">
            Draw with the <strong>▭ / ⬠</strong> tools (top-left), then name &amp; save. Use the map buttons to{' '}
            <strong>📍 locate</strong>, <strong>▣ fit all areas</strong>, or go <strong>⤢ fullscreen</strong>.
            Switch <strong>Streets / Satellite</strong> top-right.
          </div>
        </div>

        <aside className="areasSideCol">
          <div className="areasSideHead">
            <span className="sectionLabel">Configured areas</span>
            {areas.length > 0 && <span className="areasCount">{areas.length}</span>}
          </div>
          <div className="hint">Check-in is allowed inside any of these. Click one to locate it.</div>

          <div className="areasList">
            {loading ? (
              <div className="tablePlaceholder">Loading…</div>
            ) : areas.length === 0 ? (
              <div className="tablePlaceholder">No areas yet — check-in is currently open to everyone.</div>
            ) : (
              areas.map((a) => {
                const c = areaCentroid(a)
                const pts = areaToLatLngs(a)
                return (
                  <div
                    key={a.id}
                    className="areaRow areaRowClickable"
                    onClick={() => focusArea(a)}
                    title="Click to center the map on this area"
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        focusArea(a)
                      }
                    }}
                  >
                    <span className="areaSwatch" aria-hidden="true" />
                    <div className="areaRowText">
                      <div className="areaRowName">{a.name}</div>
                      <div className="areaRowMeta">
                        {c ? `${c[0].toFixed(5)}, ${c[1].toFixed(5)}` : '—'} · {formatArea(polygonAreaSqm(pts))}
                      </div>
                    </div>
                    <button
                      className="areaDeleteBtn"
                      title="Delete this area"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDelete(a.id)
                      }}
                    >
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
              <div className="newAreaStats">
                <span className="newAreaStat">
                  <span className="areaSwatch" aria-hidden="true" />
                  {selectedPolygon.length} points
                </span>
                <span className="newAreaStat">≈ {formatArea(polygonAreaSqm(selectedPolygon))}</span>
              </div>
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
