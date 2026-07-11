import React from 'react'

export function StatCard({ icon: Icon, label, value, caption }) {
  return (
    <article className="statCard">
      <div className="statIcon">{Icon ? <Icon size={18} /> : null}</div>
      <div className="cardLabel">{label}</div>
      <div className="cardValue">{value}</div>
      {caption && <div className="statCaption">{caption}</div>}
    </article>
  )
}
