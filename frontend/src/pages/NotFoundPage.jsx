import React from 'react'

export function NotFoundPage({ onNavigate }) {
  return (
    <section className="notFound">
      <h1>Page not found</h1>
      <p>The page you requested is not available.</p>
      <button className="btn btn-primary" onClick={() => onNavigate('landing')}>Back Home</button>
    </section>
  )
}
