import React from 'react'

export function Logo({ compact = false }) {
  return (
    <span className="logo">
      <span className="logoMark">CC</span>
      {!compact && (
        <span>
          <span className="logoName">Campus Check</span>
          <span className="logoText">AI attendance suite</span>
        </span>
      )}
    </span>
  )
}
