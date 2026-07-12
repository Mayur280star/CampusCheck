const API_BASE = 'http://127.0.0.1:8000/api'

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

  workerLoginByFace: (imageBase64) =>
    requestJson('/worker/login-by-face', {
      method: 'POST',
      body: { image_base64: imageBase64 },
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


  workerCheckIn: (workerId, areaName, coords) =>
    requestJson('/worker/check-in', {
      method: 'POST',
      body: {
        worker_id: workerId,
        area_name: areaName ?? null,
        lat: coords?.lat ?? null,
        lon: coords?.lon ?? null,
        accuracy: coords?.accuracy ?? null,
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





