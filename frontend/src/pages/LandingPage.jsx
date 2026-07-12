import React from 'react'
import { ArrowRight, BarChart3, Camera, CheckCircle2, ScanFace, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { StatCard } from '../components/common/StatCard'

export function LandingPage({ onNavigate }) {
  return (
    <div className="landingPage">
      <section className="landingHero">
        <div className="heroCopy">
          <div className="eyebrow">AI-powered campus operations</div>
          <h1>AI-Powered Teacher Attendance Management</h1>
          <p>Campus Check helps institutions verify teacher attendance with face recognition, clean admin workflows, and professional reporting.</p>
          <div className="heroActions">
            <button className="btn btn-primary" onClick={() => onNavigate('login')}>
              <ScanFace size={17} /> Log in &amp; check in
            </button>
            <button className="btn btn-secondary" onClick={() => onNavigate('register')}>
              Create account <ArrowRight size={17} />
            </button>
          </div>
        </div>

        <div className="dashboardPreview" aria-label="Campus Check dashboard preview">
          <div className="previewTopbar">
            <span />
            <span />
            <span />
          </div>
          <div className="previewGrid">
            <StatCard icon={Users} label="Total Teachers" value="128" caption="+12 this term" />
            <StatCard icon={CheckCircle2} label="Present Today" value="94%" caption="Live attendance" />
            <StatCard icon={ShieldCheck} label="Recognition" value="99.2%" caption="Face match accuracy" />
          </div>
          
        </div>
      </section>

      <section className="contentSection" id="features">
        <div className="sectionHeading">
          <div className="eyebrow">Features</div>
          <h2>Everything needed for reliable teacher attendance.</h2>
        </div>
        <div className="featureGrid">
          <article><Camera size={22} /><h3>Face Recognition</h3><p>Teachers can mark attendance through camera capture with a focused workflow.</p></article>
          <article><BarChart3 size={22} /><h3>Reports</h3><p>Admins get organized records, summaries, and export-ready tables.</p></article>
          <article><ShieldCheck size={22} /><h3>Secure Roles</h3><p>Separate admin and teacher experiences keep the system clean and controlled.</p></article>
        </div>
      </section>

      <section className="contentSection altSection" id="about">
        <div className="sectionHeading">
          <div className="eyebrow">How it works</div>
          <h2>Simple for teachers. Complete for administrators.</h2>
        </div>
        <div className="stepsGrid">
          <div><span>01</span><strong> Teacher signs in</strong><p>Face recognition handles secure access.</p></div>
          <div><span>02</span><strong> Attendance is marked</strong><p>Location and status information guide the action.</p></div>
          <div><span>03</span><strong> Admin reviews reports</strong><p>Dashboards and records keep operations transparent.</p></div>
        </div>
      </section>

      <section className="contentSection">
        <div className="statsStrip">
          <div><strong>99%</strong><span>Recognition-ready workflow</span></div>
          <div><strong>2</strong><span>Focused roles</span></div>
          <div><strong>24/7</strong><span>Operational visibility</span></div>
        </div>
      </section>

      <section className="ctaSection" id="contact">
        <Sparkles size={26} />
        <h2>Ready to modernize campus attendance?</h2>
        <p>Give teachers a cleaner check-in experience and admins a dashboard they can trust.</p>
        <div className="ctaActions">
          <button className="btn btn-primary" onClick={() => onNavigate('login')}>
            <ScanFace size={17} /> Log in to check in
          </button>
          <button className="btn btn-secondary" onClick={() => onNavigate('register')}>Create account</button>
        </div>
      </section>
    </div>
  )
}
