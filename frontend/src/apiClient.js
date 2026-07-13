// Backend origin: set VITE_API_BASE at build time in production (e.g. your
// Render URL). Falls back to the local dev server. '/api' is appended here.
const API_ORIGIN = (import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000').replace(/\/$/, '')
const API_BASE = `${API_ORIGIN}/api`

async function requestJson(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })

  let data
  try {
    data = await res.json()
  } catch {
    data = null
  }

  if (!res.ok) {
    const detail = data?.detail || data?.error || `HTTP ${res.status}`
    throw new Error(detail)
  }

  if (data && data.ok === false) {
    throw new Error(data.error || 'Request failed')
  }

  return data
}

export const api = {
  adminLogin: (username, password) =>
    requestJson('/admin/login', {
      method: 'POST',
      body: { username, password },
    }),

  adminRegister: (username, password, name) =>
    requestJson('/admin/register', {
      method: 'POST',
      body: { username, password, name },
    }),

  workerMe: (workerId) => requestJson(`/worker/me?worker_id=${encodeURIComponent(workerId)}`),

  workerTodayStatus: (workerId) =>
    requestJson(`/worker/today-status?worker_id=${encodeURIComponent(workerId)}`),

  workerHistory: (workerId, startDate, endDate) =>
    requestJson(
      `/worker/history?worker_id=${encodeURIComponent(workerId)}&start_date=${encodeURIComponent(
        startDate,
      )}&end_date=${encodeURIComponent(endDate)}`,
    ),

  workerProfile: (workerId) => requestJson(`/worker/profile?worker_id=${encodeURIComponent(workerId)}`),

  updateWorkerProfile: (payload) =>
    requestJson('/worker/profile', {
      method: 'PUT',
      body: payload,
    }),

  workerLoginById: (workerId) =>
    requestJson('/worker/login', {
      method: 'POST',
      body: { worker_id: workerId },
    }),

  // Randomized, server-signed action sequence for the live face check.
  livenessSequence: () => requestJson('/worker/liveness-sequence'),

  workerLoginByFace: (imageBase64, workerId = null, token = null) =>
    requestJson('/worker/login-by-face', {
      method: 'POST',
      body: { image_base64: imageBase64, worker_id: workerId, token },
    }),

  // Randomized blink challenge (server-signed) — fetch one per verification attempt.
  livenessChallenge: () => requestJson('/worker/liveness-challenge'),

  // Blink-liveness + identity. workerId optional (set it to re-verify a known teacher).
  faceVerify: ({ frames, workerId, token } = {}) =>
    requestJson('/worker/face-verify', {
      method: 'POST',
      body: { frames, worker_id: workerId ?? null, token: token ?? null },
    }),

  workerAttendanceAreas: () => requestJson('/worker/attendance-areas'),


  workerCheckIn: (workerId, areaName, coords, ticket = null) =>
    requestJson('/worker/check-in', {
      method: 'POST',
      body: {
        worker_id: workerId,
        area_name: areaName ?? null,
        lat: coords?.lat ?? null,
        lon: coords?.lon ?? null,
        accuracy: coords?.accuracy ?? null,
        ticket: ticket ?? null,
      },
    }),

  workerCheckOut: (workerId) =>
    requestJson('/worker/check-out', {
      method: 'POST',
      body: { worker_id: workerId },
    }),

  overviewStats: (startDate, endDate) => {
    // backend supports target_date optionally; frontend currently keeps it simple.
    return requestJson('/attendance/overview')
  },

  // matches Streamlit get_open_attendance_sessions()
  openSessions: () => requestJson('/attendance/open-sessions'),

  // Present vs absent today (admin "Today" dashboard)
  todayRoster: () => requestJson('/attendance/today-roster'),

  // Recent identity events (new signups + face logins) for the admin dashboard
  auditEvents: (limit = 20) => requestJson(`/admin/audit-events?limit=${encodeURIComponent(limit)}`),

  // Teacher signup approval
  pendingTeachers: () => requestJson('/admin/pending-teachers'),
  approveTeacher: (workerId) =>
    requestJson(`/admin/teachers/${encodeURIComponent(workerId)}/approve`, { method: 'POST' }),
  removeTeacher: (workerId) =>
    requestJson(`/admin/teachers/${encodeURIComponent(workerId)}`, { method: 'DELETE' }),

  // Admin fallback: mark a teacher present when their device can't
  adminManualCheckIn: (workerId) =>
    requestJson('/admin/attendance/manual-checkin', { method: 'POST', body: { worker_id: workerId } }),

  // Admin ⇄ teacher messaging
  messageThreads: () => requestJson('/admin/messages/threads'),
  adminThread: (workerId) => requestJson(`/admin/messages/${encodeURIComponent(workerId)}`),
  adminSendMessage: (workerId, body) =>
    requestJson(`/admin/messages/${encodeURIComponent(workerId)}`, { method: 'POST', body: { body } }),
  workerMessages: (workerId) => requestJson(`/worker/messages?worker_id=${encodeURIComponent(workerId)}`),
  workerUnreadCount: (workerId) =>
    requestJson(`/worker/messages/unread-count?worker_id=${encodeURIComponent(workerId)}`),
  workerSendMessage: (workerId, body) =>
    requestJson('/worker/messages', { method: 'POST', body: { worker_id: workerId, body } }),

  // matches Streamlit force_checkout_worker(log_id)
  forceCheckoutOpenSession: (logId) =>
    requestJson(`/attendance/open-sessions/${encodeURIComponent(logId)}/force-checkout`, {
      method: 'POST',
    }),

  attendanceRecords: (startDate, endDate) =>
    requestJson(`/attendance/records?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`),

  // GET/POST/DELETE /attendance/areas
  attendanceAreas: () => requestJson('/attendance/areas'),
  createAttendanceArea: (payload) =>
    requestJson('/attendance/areas', {
      method: 'POST',
      body: payload,
    }),
  deleteAttendanceArea: (areaId) =>
    requestJson(`/attendance/areas/${encodeURIComponent(areaId)}`, {
      method: 'DELETE',
    }),

  appSettings: () => requestJson('/settings'),
  updateAppSettings: (expectedStartTime) =>
    requestJson('/settings', {
      method: 'PUT',
      body: { expected_start_time: expectedStartTime },
    }),


  workerSignupByFace: (name, imageBase64) =>
    requestJson('/worker/signup', {
      method: 'POST',
      body: { name, image_base64: imageBase64 },
    }),

  // teachers are mapped to the existing workers table in this project
  teachers: () => requestJson('/admin/teachers'),
}





