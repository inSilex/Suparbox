// Suparbox mock Arbox server.
// Mimics the Arbox API v2 endpoints used by the SPA, backed entirely by placebo data.
// Zero dependencies — plain Node http.

import http from 'node:http'
import { buildLessons, buildProfile, buildFeed, LOCATIONS, MEMBERSHIPS, FRIENDS, SELF_USER, toDateString } from './data.js'

const PORT = Number(process.env.MOCK_PORT || 8787)
const LATENCY_MS = Number(process.env.MOCK_LATENCY_MS ?? 150)

// ---------------------------------------------------------------------------
// In-memory state
// ---------------------------------------------------------------------------

const lessons = buildLessons()
let profile = buildProfile()
let feed = buildFeed(lessons)

let mfaCounter = 1
const mfaSessions = new Map() // mfa id -> email

// Test-only: rebuild all placebo state (used by the RTL test suite)
function resetState() {
  lessons.clear()
  for (const [id, lesson] of buildLessons()) lessons.set(id, lesson)
  profile = buildProfile()
  feed = buildFeed(lessons)
  mfaSessions.clear()
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type, accesstoken, refreshtoken, whitelabel, referername, version, accept, origin',
    'access-control-max-age': '86400',
  }
}

function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body ?? null)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    ...corsHeaders(),
    ...headers,
  })
  res.end(payload)
}

function sendText(res, status, text) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    ...corsHeaders(),
  })
  res.end(text)
}

async function readJsonBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf-8').trim()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    return null // signal bad JSON
  }
}

function makeTokens() {
  const n = Math.random().toString(36).slice(2)
  return { token: `mock-access-${n}`, refreshToken: `mock-refresh-${n}` }
}

function loginPayload() {
  const { token, refreshToken } = makeTokens()
  return {
    data: {
      id: SELF_USER.id,
      email: SELF_USER.email,
      first_name: SELF_USER.first_name,
      last_name: SELF_USER.last_name,
      full_name: SELF_USER.full_name,
      full_name_shorten: SELF_USER.full_name_shorten,
      last_name_shorten: SELF_USER.last_name_shorten,
      language: SELF_USER.language,
      image: SELF_USER.image,
      token,
      refreshToken,
      is_user: true,
    },
  }
}

function lessonView(lesson) {
  // Shallow copy — handlers mutate the source lesson directly, views are returned as-is
  return lesson
}

function lessonsInRange(from, to, locationsBoxId = null) {
  // Compare date portions only: lesson.date is 'YYYY-MM-DD' while from/to are full
  // ISO timestamps, and plain string compare would wrongly exclude the from-date
  // ('2026-12-07' < '2026-12-07T00:00:00.000Z' because the former is a prefix).
  const fromKey = String(from ?? '').slice(0, 10)
  const toKey = String(to ?? '').slice(0, 10)
  return [...lessons.values()]
    .filter((l) => (!fromKey || l.date >= fromKey) && (!toKey || l.date <= toKey))
    .filter((l) => locationsBoxId == null || l.locations_box_fk === locationsBoxId)
    .map(lessonView)
}

// ---------------------------------------------------------------------------
// Routes
//   Each handler: (req, res, ctx) => void. ctx = { body, params, query }
// ---------------------------------------------------------------------------

const routes = [
  // --- test helpers (not part of the Arbox API) ---
  ['POST', /^\/__test\/reset$/, () => { resetState(); return { ok: true } }, { public: true }],

  // --- auth / misc ---
  ['POST', /^\/api\/v2\/whiteLabel\/properties$/, () => ({ data: { name: 'Suparbox Mock' } }), { public: true }],

  ['POST', /^\/api\/v2\/user\/login$/, (req, res, { body }) => {
    if (!body?.email || !body?.password) {
      return sendJson(res, 400, { error: { messageToUser: 'Email and password are required.' } })
    }
    return sendJson(res, 200, loginPayload())
  }, { public: true }],

  ['POST', /^\/api\/v2\/mfa$/, (req, res, { body }) => {
    if (!body?.value) {
      return sendJson(res, 400, { error: { messageToUser: 'Email or phone is required.' } })
    }
    const id = mfaCounter++
    mfaSessions.set(id, body.value)
    // Placebo: any 4-digit code is accepted. The id is echoed back as a plain number.
    return sendJson(res, 200, id)
  }, { public: true }],

  ['POST', /^\/api\/v2\/user\/mfa\/login$/, (req, res, { body }) => {
    if (!mfaSessions.has(body?.id)) {
      return sendJson(res, 400, { error: { messageToUser: 'MFA session not found. Request a new code.' } })
    }
    if (!/^\d{4}$/.test(String(body?.code ?? ''))) {
      return sendJson(res, 400, { error: { messageToUser: 'Incorrect MFA code.' } })
    }
    mfaSessions.delete(body.id)
    return sendJson(res, 200, loginPayload())
  }, { public: true }],

  ['POST', /^\/api\/v2\/user\/deviceToken$/, () => ({ data: 'ok' })],

  ['GET', /^\/api\/v2\/messagesCenter\/count$/, (req, res) => sendText(res, 200, '75')],

  // --- user data ---
  ['GET', /^\/api\/v2\/user\/profile$/, () => ({ data: profile })],

  ['GET', /^\/api\/v2\/user\/feed$/, (req, res) => sendJson(res, 200, feed)],

  ['DELETE', /^\/api\/v2\/user\/feed$/, (req, res, { body }) => {
    const id = body?.id
    feed = {
      ...feed,
      boxMessage: (feed.boxMessage ?? []).filter((m) => m.id !== id),
      scheduleInvitation: (feed.scheduleInvitation ?? []).filter((m) => m.id !== id),
      topPriority: {
        items: (feed.topPriority?.items ?? []).filter((m) => m.id !== id),
      },
    }
    return sendJson(res, 200, 1)
  }],

  // --- boxes / memberships ---
  ['GET', /^\/api\/v2\/boxes\/locations$/, () => ({ data: LOCATIONS })],

  ['GET', /^\/api\/v2\/boxes\/(\d+)\/memberships\/.+$/, (req, res, { params }) => {
    const boxId = Number(params[0])
    return sendJson(res, 200, { data: MEMBERSHIPS.filter((m) => m.box_fk === boxId) })
  }],

  // --- schedule ---
  ['POST', /^\/api\/v2\/schedule\/weekly$/, (req, res, { body }) => {
    // The SPA fetches the weekly grid via betweenDates; weekly is kept for completeness.
    return sendJson(res, 200, lessonsInRange(body?.from, body?.to, body?.locations_box_id ?? null))
  }],

  ['POST', /^\/api\/v2\/schedule\/betweenDates$/, (req, res, { body }) => {
    return sendJson(res, 200, { data: lessonsInRange(body?.from, body?.to, body?.locations_box_id ?? null) })
  }],

  ['POST', /^\/api\/v2\/schedule\/getUserClasses$/, (req, res, { body }) => {
    const direction = body?.direction ?? 'both'
    const today = toDateString(new Date())
    const booked = [...lessons.values()].filter((l) => l.user_booked !== 0)
    let filtered = booked
    if (direction === 'next') filtered = booked.filter((l) => l.date >= today)
    if (direction === 'prev') filtered = booked.filter((l) => l.date < today)
    return sendJson(res, 200, { data: filtered })
  }],

  // --- bookings ---
  ['POST', /^\/api\/v2\/scheduleUser\/insert$/, (req, res, { body }) => {
    const lesson = lessons.get(body?.schedule_id)
    if (!lesson) return sendJson(res, 404, { error: { messageToUser: 'Lesson not found.' } })
    if (lesson.user_booked !== 0) {
      return sendJson(res, 400, { error: { messageToUser: [{ message: 'You are already booked to this lesson.' }] } })
    }
    if (lesson.free <= 0) {
      return sendJson(res, 400, { error: { messageToUser: [{ message: 'This class is full. Join the standby list instead.' }] } })
    }
    // Real API semantics: user_booked is the schedule-user id when booked, 0 otherwise
    lesson.user_booked = 500000 + lesson.id
    lesson.schedule_user_id = lesson.user_booked
    lesson.registered = Math.min(lesson.max_users, lesson.registered + 1)
    lesson.free = Math.max(0, lesson.max_users - lesson.registered)
    return sendJson(res, 200, { data: { id: lesson.schedule_user_id, schedule_id: lesson.id } })
  }],

  ['POST', /^\/api\/v2\/scheduleUser\/delete$/, (req, res, { body }) => {
    const lesson = lessons.get(body?.schedule_id)
    if (!lesson) return sendJson(res, 404, { error: { messageToUser: 'Lesson not found.' } })
    lesson.user_booked = 0
    lesson.schedule_user_id = null
    lesson.registered = Math.max(0, lesson.registered - 1)
    lesson.free = Math.max(0, lesson.max_users - lesson.registered)
    return sendJson(res, 200, { data: { id: body?.schedule_user_id ?? null } })
  }],

  // --- standby ---
  ['POST', /^\/api\/v2\/scheduleStandBy\/insert$/, (req, res, { body }) => {
    const lesson = lessons.get(body?.schedule_id)
    if (!lesson) return sendJson(res, 404, { error: { messageToUser: 'Lesson not found.' } })
    if (lesson.user_in_standby === 0) {
      // Real API semantics: user_in_standby is the standby entry id when on standby, 0 otherwise
      lesson.user_in_standby = 600000 + lesson.id
      lesson.stand_by_position = (lesson.schedule_stand_by?.length ?? 0) + 1
      lesson.schedule_stand_by = [...(lesson.schedule_stand_by ?? []), { id: lesson.user_in_standby, first_name: SELF_USER.first_name, last_name: SELF_USER.last_name }]
    }
    return sendJson(res, 200, { data: { schedule_id: lesson.id } })
  }],

  ['POST', /^\/api\/v2\/scheduleStandBy\/delete$/, (req, res, { body }) => {
    const lesson = [...lessons.values()].find((l) => l.user_in_standby !== 0 && (l.schedule_stand_by ?? []).some((s) => s.id === body?.schedule_stand_by_id))
    if (lesson) {
      lesson.user_in_standby = 0
      lesson.stand_by_position = null
      lesson.schedule_stand_by = (lesson.schedule_stand_by ?? []).filter((s) => s.id !== body?.schedule_stand_by_id)
    }
    return sendJson(res, 200, { data: { id: body?.schedule_stand_by_id ?? null } })
  }],

  // --- friends ---
  ['POST', /^\/api\/v2\/userToUser\/schedule\/invite$/, (req, res, { body }) => {
    if (!body?.schedule_id || !body?.friend_users_id) {
      return sendJson(res, 400, { error: { messageToUser: 'Missing schedule or friend.' } })
    }
    // Placebo: always succeed. The SPA's loose parser only accepts objects/arrays,
    // so wrap the placebo string in a data envelope.
    return sendJson(res, 200, { data: 'ok' })
  }],
]

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  const path = url.pathname

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders())
    return res.end()
  }

  const route = routes.find(([method, pattern]) => method === req.method && pattern.test(path))
  if (!route) {
    return sendJson(res, 404, { error: { messageToUser: `Mock: no route for ${req.method} ${path}` } })
  }

  const [method, pattern, handler, opts = {}] = route

  if (!opts.public && !req.headers.accesstoken) {
    return sendJson(res, 401, { error: { messageToUser: 'Authentication required. Please log in.' } })
  }

  const body = await readJsonBody(req)
  if (body === null) {
    return sendJson(res, 400, { error: { messageToUser: 'Invalid JSON body.' } })
  }

  const params = pattern.exec(path)?.slice(1) ?? []

  if (LATENCY_MS > 0) await sleep(LATENCY_MS)

  try {
    // Handlers may either send the response themselves (returning undefined)
    // or simply return a JSON-serializable value which we send with 200.
    const result = await handler(req, res, { body, params, query: url.searchParams })
    if (!res.writableEnded && result !== undefined) {
      sendJson(res, 200, result)
    }
    return
  } catch (err) {
    console.error('[mock] handler error:', err)
    return sendJson(res, 500, { error: { messageToUser: 'Mock server error.' } })
  }
})

server.listen(PORT, () => {
  console.log(`[mock] Suparbox mock Arbox server listening on http://localhost:${PORT}`)
  console.log(`[mock] Point the SPA at it with VITE_ARBOX_BASE_URL=http://localhost:${PORT}`)
  console.log('[mock] Any email/password or any 4-digit MFA code will log in as Maya Cohen.')
})