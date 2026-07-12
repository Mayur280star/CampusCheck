import React from 'react'

// Single-series magnitude bar chart. One hue (the brand green ramp), no legend
// (the card title names the series), values in muted ink tokens, baseline-anchored
// rounded bars — matches the landing-page chart look and adapts to dark mode.
export function BarChart({ data, unit = '', emptyLabel = 'No data to chart yet.' }) {
  const points = Array.isArray(data) ? data : []
  if (points.length === 0) {
    return <div className="tablePlaceholder">{emptyLabel}</div>
  }

  const max = Math.max(1, ...points.map((d) => Number(d.value) || 0))

  return (
    <div className="barChart" role="img" aria-label="Bar chart">
      {points.map((d, i) => {
        const v = Number(d.value) || 0
        const pct = v > 0 ? Math.max(3, (v / max) * 100) : 0
        return (
          <div className="barCol" key={`${d.label}-${i}`} title={`${d.label}: ${v}${unit ? ` ${unit}` : ''}`}>
            <div className="barValue">{v}</div>
            <div className="barTrack">
              <div className="barFill" style={{ height: `${pct}%` }} />
            </div>
            <div className="barLabel">{d.label}</div>
          </div>
        )
      })}
    </div>
  )
}
