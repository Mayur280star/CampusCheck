import React from 'react'
import { Download, FileText, Printer } from 'lucide-react'

export function ReportsPage() {
  return (
    <div className="pageStack">
      <section className="card">
        <div className="cardHeader">
          <div><div className="sectionLabel">Reports</div><div className="hint">Filter attendance records and export professional reports.</div></div>
          <div className="buttonGroup">
            <button className="btn btn-secondary"><Download size={16} /> Export CSV</button>
            <button className="btn btn-secondary"><FileText size={16} /> Export PDF</button>
            <button className="btn btn-primary"><Printer size={16} /> Print</button>
          </div>
        </div>
        <div className="filterGrid">
          <input className="input" placeholder="Teacher" />
          <input className="input" type="date" />
          <select className="input"><option>Status</option><option>Present</option><option>Absent</option><option>Late</option></select>
        </div>
      </section>
      <section className="card">
        <div className="chartPlaceholder"><span /><span /><span /><span /><span /></div>
      </section>
      <section className="card tableCard">
        <table>
          <thead><tr><th>Teacher</th><th>Date</th><th>Status</th><th>Time</th></tr></thead>
          <tbody><tr><td>-</td><td>-</td><td>-</td><td>-</td></tr></tbody>
        </table>
      </section>
    </div>
  )
}
