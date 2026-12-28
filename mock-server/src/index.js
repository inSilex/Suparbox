// Suparbox mock Arbox server.
// Mimics the Arbox API v2 endpoints used by the SPA, backed entirely by placebo data.
// Zero dependencies — plain Node http.

import http from 'node:http'
import { buildLessons, buildProfile, buildFeed, buildGymbestWeek, LOCATIONS, MEMBERSHIPS, FRIENDS, SELF_USER, toDateString, getTrapInfo, listTraps, TRAP_INVITE_FRIEND_IDS } from './data.js'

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

// Test-only: forced failure behaviors for action endpoints, so any error/success
// path can be exercised visually. op -> { status, message, times }.
// Set via POST /__test/behavior, consumed by the action handlers below.
const forcedBehaviors = new Map()
const BEHAVIOR_OPS = ['subscribe', 'unsubscribe', 'joinStandby', 'leaveStandby', 'invite']

// Test-only: inbox for the fake push-service endpoint below (web-push
// requests the alarm worker sends during local testing). Capped at 20.
const pushInbox = []

function consumeBehavior(op) {
  const entry = forcedBehaviors.get(op)
  if (!entry) return null
  entry.times -= 1
  if (entry.times <= 0) forcedBehaviors.delete(op)
  return { status: entry.status, message: entry.message }
}

// Test-only: rebuild all placebo state (used by the RTL test suite)
function resetState() {
  lessons.clear()
  for (const [id, lesson] of buildLessons()) lessons.set(id, lesson)
  profile = buildProfile()
  feed = buildFeed(lessons)
  mfaSessions.clear()
  forcedBehaviors.clear()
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

  // Force the next N calls of an action to fail, e.g. to test error toasts:
  //   POST /__test/behavior { "op": "subscribe", "status": 429, "times": 2 }
  // Ops: subscribe | unsubscribe | joinStandby | leaveStandby | invite
  ['POST', /^\/__test\/behavior$/, (req, res, { body }) => {
    const op = body?.op
    if (!BEHAVIOR_OPS.includes(op)) {
      return sendJson(res, 400, { error: { messageToUser: `Unknown op. Expected one of: ${BEHAVIOR_OPS.join(', ')}.` } })
    }
    const status = Number(body?.status ?? 400)
    const times = Math.max(1, Number(body?.times ?? 1))
    const message = body?.message ?? `Mock-forced failure for ${op} (${status}).`
    forcedBehaviors.set(op, { status, message, times })
    return { ok: true, op, status, times }
  }, { public: true }],

  ['GET', /^\/__test\/behavior$/, () => ({
    data: [...forcedBehaviors.entries()].map(([op, b]) => ({ op, status: b.status, message: b.message, times: b.times })),
  }), { public: true }],

  ['DELETE', /^\/__test\/behavior$/, () => { forcedBehaviors.clear(); return { ok: true } }, { public: true }],

  // Lists every baked-in trap lesson (id, date, failure modes) so tests and
  // humans can discover them without digging through data.js.
  ['GET', /^\/__test\/traps$/, () => ({ traps: listTraps() }), { public: true }],

  // --- Gymbest programming mirror (not part of the Arbox API) ---------------
  // Mirrors GET /gymbest/workouts on the alarm worker (worker/src/index.ts):
  // same query param, response shape, and visibility filtering (public,
  // non-internal groups only). No auth, like the worker.
  ['GET', /^\/gymbest\/workouts$/, (req, res, { query }) => {
    const date = query.get('date') ?? toDateString(new Date())
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00`).getTime())) {
      sendJson(res, 400, { error: 'date must be a valid ISO date (YYYY-MM-DD)' })
      return
    }
    return buildGymbestWeek(date)
  }, { public: true }],

  // --- test-only: fake push-service endpoint ------------------------------
  // The alarm worker (worker/src/index.ts) POSTs a web-push request to the
  // endpoint advertised by the subscription. Point a fake subscription's
  // endpoint here and local worker runs deliver "pushes" to this inbox
  // instead of a real push service (FCM / Mozilla autopush). Replies 201
  // like a real push service; GET inspects, DELETE clears.
  ['POST', /^\/__test\/push-inbox$/, async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    pushInbox.push({
      received_at: new Date().toISOString(),
      authorization: req.headers.authorization ?? null,
      'content-encoding': req.headers['content-encoding'] ?? null,
      'content-type': req.headers['content-type'] ?? null,
      ttl: req.headers.ttl ?? null,
      body_bytes: body.length,
      body_base64: body.toString('base64'),
    })
    if (pushInbox.length > 20) pushInbox.shift()
    res.writeHead(201, corsHeaders())
    return res.end(JSON.stringify({ ok: true }))
  }, { public: true, raw: true }],

  ['GET', /^\/__test\/push-inbox$/, () => ({ inbox: pushInbox }), { public: true }],

  ['DELETE', /^\/__test\/push-inbox$/, () => { pushInbox.length = 0; return { ok: true } }, { public: true }],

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
      notifications: {
        ...(feed.notifications ?? {}),
        items: (feed.notifications?.items ?? []).filter((m) => m.id !== id),
      },
    }
    return sendJson(res, 200, 1)
  }],

  // Friend connection actions (HAR 2026-11-29/2026-12-13): approving sends
  // {"id": <requester user id>, "action": "approveFriend", "profile": false}.
  // There is no decline action in the real API — declining is deleting the
  // feed card (DELETE /user/feed above).
  ['POST', /^\/api\/v2\/friendConnection$/, (req, res, { body }) => {
    const userId = body?.id
    if (userId == null || body?.action !== 'approveFriend') {
      return sendJson(res, 400, { error: { messageToUser: 'Unsupported friend connection action.' } })
    }
    const relations = profile.friend_connection ?? []
    let relation = relations.find((r) =>
      (r.users_id === userId && r.friend_users_id === profile.id) ||
      (r.friend_users_id === userId && r.users_id === profile.id))
    const nowIso = new Date().toISOString()
    if (relation) {
      const updated = { ...relation, status: 1, updated_at: nowIso }
      relation = updated
      profile.friend_connection = relations.map((r) => (r.id === updated.id ? updated : r))
    } else {
      relation = {
        id: 9000 + relations.length + 1,
        users_id: userId,
        friend_users_id: profile.id,
        status: 1,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        my_request: false,
      }
      profile.friend_connection = [...relations, relation]
    }
    // The real API keeps the feed card until it's deleted; mark its embedded
    // relation approved so clients that refetch without deleting see it as
    // resolved (our parser filters status !== 0).
    if (feed.notifications?.items) {
      feed = {
        ...feed,
        notifications: {
          ...feed.notifications,
          items: feed.notifications.items.map((item) =>
            item.action === 'friendRequest' && item.friend_connection?.users_id === userId
              ? { ...item, friend_connection: { ...item.friend_connection, status: 1 } }
              : item),
        },
      }
    }
    return sendJson(res, 200, { data: { id: userId, our_relation: relation, is_user: true } })
  }],

  // --- boxes / memberships ---
  ['GET', /^\/api\/v2\/boxes\/locations$/, () => ({ data: LOCATIONS })],

  // UI wording, fetched by the official app at startup (HAR) and used by
  // the SPA for the profile bubble's monthly-lesson lines.
  ['GET', /^\/api\/v2\/translations\/(\w+)$/, () => ({
    hash: 'mock',
    default: {
      screensMembershipCardBookingsLeft: '{{leftUnit}} bookings remaining out of {{totalSessions}}',
      screensMembershipCardBookingsLeftOnly: 'valid until {{endDate}}',
    },
  })],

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
    const forced = consumeBehavior('subscribe')
    if (forced) {
      return sendJson(res, forced.status, { error: { messageToUser: [{ message: forced.message }] } })
    }
    const trap = getTrapInfo(body?.schedule_id, 'subscribe')
    if (trap) return sendJson(res, trap.status, { error: { messageToUser: [{ message: trap.message }] } })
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
    const forced = consumeBehavior('unsubscribe')
    if (forced) {
      return sendJson(res, forced.status, { error: { messageToUser: [{ message: forced.message }] } })
    }
    const trap = getTrapInfo(body?.schedule_id, 'unsubscribe')
    if (trap) return sendJson(res, trap.status, { error: { messageToUser: [{ message: trap.message }] } })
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
    const forced = consumeBehavior('joinStandby')
    if (forced) {
      return sendJson(res, forced.status, { error: { messageToUser: [{ message: forced.message }] } })
    }
    const trap = getTrapInfo(body?.schedule_id, 'joinStandby')
    if (trap) return sendJson(res, trap.status, { error: { messageToUser: [{ message: trap.message }] } })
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
    const forced = consumeBehavior('leaveStandby')
    if (forced) {
      return sendJson(res, forced.status, { error: { messageToUser: [{ message: forced.message }] } })
    }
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
    const forced = consumeBehavior('invite')
    if (forced) {
      return sendJson(res, forced.status, { error: { messageToUser: [{ message: forced.message }] } })
    }
    if (!body?.schedule_id || !body?.friend_users_id) {
      return sendJson(res, 400, { error: { messageToUser: 'Missing schedule or friend.' } })
    }
    // Baked-in trap: inviting Tamar always fails with a 500.
    if (TRAP_INVITE_FRIEND_IDS.has(body.friend_users_id)) {
      return sendJson(res, 500, { error: { messageToUser: [{ message: 'Could not send the invitation. Please try again later.' }] } })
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

  // Routes with `raw: true` receive the unparsed request stream instead (the
  // push-service simulator gets an encrypted binary web-push body).
  const body = opts.raw ? undefined : await readJsonBody(req)
  if (!opts.raw && body === null) {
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