import React from 'react'

export function StatusMessage({ children, tone = 'danger' }) {
  if (!children) return null

  return <div className={`statusMessage status-${tone}`}>{children}</div>
}
