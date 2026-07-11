import React from 'react'
import { Camera, Clock, ScanFace } from 'lucide-react'

export function AttendancePage() {
  return (
    <div className="attendanceCapturePage">
      <section className="cameraStage">
        <div className="statusPill"><span /> Camera Ready</div>
        <div className="cameraFrame"><ScanFace size={84} /></div>
        <div className="buttonGroup captureActions">
          <button className="btn btn-primary">Capture</button>
          <button className="btn btn-secondary">Retake</button>
          <button className="btn btn-ghost">Stop Camera</button>
        </div>
      </section>
      <aside className="card sidePanel">
        <div className="sectionLabel">Teacher Information</div>
        <div className="infoList">
          <div><span>Recognition Confidence</span><strong>-</strong></div>
          <div><span>Time</span><strong><Clock size={14} /> Now</strong></div>
          <div><span>Attendance Status</span><strong>Waiting</strong></div>
          <div><span>Camera</span><strong><Camera size={14} /> Ready</strong></div>
        </div>
      </aside>
    </div>
  )
}
