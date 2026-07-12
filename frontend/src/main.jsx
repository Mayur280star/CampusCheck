import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/global.css'
import './styles/Buttons.css'
import './styles/Cards.css'
import './styles/Forms.css'
import './styles/Navbar.css'
import './styles/Footer.css'
import './styles/Home.css'
import './styles/Auth.css'
import './styles/Dashboard.css'
import './styles/Attendance.css'
import './styles/Location.css'
import './styles/Roster.css'
import './styles/Animations.css'
import './styles/Responsive.css'

const rootEl = document.getElementById('root')
if (!rootEl) {
  throw new Error('Root element #root not found')
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

