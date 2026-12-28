// Placebo dataset for the Suparbox mock Arbox server.
// All data is generated relative to "today" so the schedule always looks fresh.

const TIMEZONE = 'Asia/Jerusalem'

const COACHES = {
  1: { id: 1, first_name: 'Dan', last_name: 'Levi' },
  2: { id: 2, first_name: 'Roie', last_name: 'Sharon' },
  3: { id: 3, first_name: 'Ana', last_name: 'Popov' },
  4: { id: 4, first_name: 'Yarden', last_name: 'Mizrahi' },
  5: { id: 5, first_name: 'Omar', last_name: 'Haddad' },
}

const LOCATIONS = [
  { id: 1, name: 'Suparbox Downtown', address: '12 Allenby St.', city: 'Tel Aviv', country: 'IL', phone: '+972-3-5555555', email: 'downtown@suparbox.mock', website: null, cloudinary_image: null, external_url_id: null },
  { id: 2, name: 'Suparbox North', address: '48 HaYarkon Blvd.', city: 'Haifa', country: 'IL', phone: '+972-4-5555555', email: 'north@suparbox.mock', website: null, cloudinary_image: null, external_url_id: null },
]

// Array order matters: the SPA defaults its selection to the first active
// membership, so the quota-carrying plan comes first — that's what makes
// the profile bubble's monthly-lesson line visible on a fresh load.
const MEMBERSHIPS = [
  {
    // Active plan with a monthly allowance — carries the quota fields in
    // the feed's memberships section (see buildFeed below), as the real
    // API does (HAR 2026-11-29 / 2026-12-13).
    id: 7003, user_fk: 42, box_fk: 1, active: 1, mt_type: 'plan', start: null, end: null,
    membership_types: { id: 3, name: 'Monthly 8', type: 'plan', show_in_app: 1 },
  },
  {
    id: 7001, user_fk: 42, box_fk: 1, active: 1, mt_type: 'unlimited', start: null, end: null,
    membership_types: { id: 1, name: 'Unlimited', type: 'unlimited', show_in_app: 1 },
  },
  {
    id: 7002, user_fk: 42, box_fk: 1, active: 0, mt_type: 'classes', start: null, end: null,
    membership_types: { id: 2, name: '10 Classes', type: 'packages', show_in_app: 1 },
  },
]

const FRIENDS = [
  { id: 77, first_name: 'Ori', last_name: 'Levi', full_name: 'Ori Levi', full_name_shorten: 'Ori L.', last_name_shorten: 'Levi', image: null, is_user: true, users_boxes_active: [{ box_fk: 1, box: { id: 1, name: 'Suparbox' } }] },
  { id: 78, first_name: 'Tamar', last_name: 'Avrahami', full_name: 'Tamar Avrahami', full_name_shorten: 'Tamar A.', last_name_shorten: 'Avrahami', image: null, is_user: true, users_boxes_active: [{ box_fk: 1, box: { id: 1, name: 'Suparbox' } }] },
]

// Not friends yet — sender of the mock's incoming friend-request feed card.
const PENDING_REQUEST_USER = { id: 79, first_name: 'Dana', last_name: 'Kochavi', full_name: 'Dana Kochavi', full_name_shorten: 'Dana K.', last_name_shorten: 'Kochavi', image: null, is_user: true }

const SELF_USER = {
  id: 42,
  email: 'demo@suparbox.mock',
  first_name: 'Maya',
  last_name: 'Cohen',
  language: 'en',
  image: null,
  is_user: true,
  full_name: 'Maya Cohen',
  full_name_shorten: 'Maya C.',
  last_name_shorten: 'Cohen',
}

// Weekly templates keyed by JS getDay() (0 = Sunday). [start, durationMin, category, coachId, locationId, maxUsers]
const TEMPLATES = {
  0: [ // Sunday
    ['09:00', 60, 'Open Mat Jiu-Jitsu', 3, 1, 20],
    ['18:00', 60, 'Boxing', 2, 1, 12],
    ['19:15', 45, 'Strength & Conditioning', 1, 2, 14],
  ],
  1: [ // Monday
    ['06:30', 60, 'Kickboxing', 4, 1, 12],
    ['18:00', 60, 'Boxing', 2, 1, 12],
    ['19:30', 60, 'Jiu-Jitsu — Gi', 3, 2, 18],
  ],
  2: [ // Tuesday
    ['07:00', 45, 'Strength & Conditioning', 1, 2, 14],
    ['17:30', 60, 'Muay Thai', 5, 1, 12],
    ['19:00', 60, 'Boxing', 2, 1, 12],
  ],
  3: [ // Wednesday
    ['06:30', 60, 'Kickboxing', 4, 1, 12],
    ['18:00', 60, 'Boxing', 2, 1, 12],
    ['19:30', 60, 'Jiu-Jitsu — No-Gi', 3, 2, 18],
  ],
  4: [ // Thursday
    ['07:00', 45, 'Strength & Conditioning', 1, 2, 14],
    ['17:30', 60, 'Muay Thai', 5, 1, 12],
    ['19:00', 60, 'Boxing', 2, 1, 12],
  ],
  5: [ // Friday
    ['08:00', 60, 'Boxing Fundamentals', 2, 1, 12],
    ['09:15', 60, 'Open Mat Jiu-Jitsu', 3, 1, 20],
  ],
  6: [], // Saturday
}

const BOOKED_USER_POOL = [
  'Ariel Kaplan', 'Nofar Ben-David', 'Liam Levi', 'Shira Friedman', 'Idan Cohen',
  'Maayan Peretz', 'Eitan Shapiro', 'Jessa Mizrahi', 'Tom Azulay', 'Rina Biton',
]

function pad(n) { return String(n).padStart(2, '0') }

export function toDateString(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function addDays(base, days) {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  return d
}

// Deterministic small hash so "random" values are stable across requests
function seeded(id, mod) {
  let h = 2166136261
  for (const ch of String(id)) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % mod
}

/**
 * Builds one lesson object in the shape the real API returns.
 */
function makeLessonObj({ id, date, dateStr, dayOfWeek, time, duration, category, coachId, locationId, maxUsers, today, registered }) {
  const coach = COACHES[coachId]
  const [hh, mm] = time.split(':').map(Number)
  const endDate = new Date(date)
  endDate.setHours(hh, mm + duration, 0, 0)
  const endTime = `${pad(endDate.getHours())}:${pad(endDate.getMinutes())}`
  const past = date < today

  const bookedCount = Math.min(registered, 4)
  const booked_users = []
  for (let i = 0; i < bookedCount; i++) {
    const name = BOOKED_USER_POOL[(id + i * 7) % BOOKED_USER_POOL.length]
    const [first, last] = name.split(' ')
    booked_users.push({ id: 5000 + ((id + i) % 900), first_name: first, last_name: last, full_name: name, image: null, is_user: true })
  }

  return {
    id,
    date: dateStr,
    time, // real API returns "HH:mm"
    end_time: endTime,
    date_time: { date: `${dateStr} ${time}:00`, timezone: TIMEZONE },
    day_of_week: dayOfWeek,
    coach_fk: coachId,
    second_coach_fk: null,
    box_fk: 1,
    locations_box_fk: locationId,
    max_users: maxUsers,
    has_spots: 1,
    // Real HAR data: most lessons open registration 72h before class; a few
    // (kids' classes etc.) use 0 = always open. Mirror that mix: distant
    // lessons show Locked like the real app, while ~1/6 of lessons stay
    // joinable at any distance so joining is always possible somewhere.
    enable_registration_time: seeded(id, 6) === 0 ? 0 : 72,
    status: 'active', // real API value; the SPA hides lessons whose status is not 'active'
    past: past ? 1 : 0,
    user_booked: 0,
    user_in_standby: 0,
    stand_by_position: null,
    schedule_user_id: null,
    registered,
    free: Math.max(0, maxUsers - registered),
    booked_users,
    schedule_stand_by: [],
    coach: { id: coach.id, full_name: `${coach.first_name} ${coach.last_name}`, first_name: coach.first_name, last_name: coach.last_name },
    second_coach: null,
    box_categories: { name: category },
    locations_box: { id: locationId, location: locationId === 1 ? 'Downtown' : 'North' },
    series: {
      membership_types: [
        { id: 1, name: 'Unlimited', type: 'unlimited', show_in_app: 1 },
        { id: 2, name: '10 Classes', type: 'packages', show_in_app: 1 },
      ],
    },
  }
}

/**
 * Baked-in failure modes ("trap" lessons). Every week's Sunday carries four
 * lessons whose categories start with "Trap:"; clicking them in the UI always
 * reproduces a specific server failure, no curl needed. Deliberately
 * unrealistic on purpose (e.g. shows free space but rejects the join) — tests
 * must exclude trap lessons when hunting for natural ones.
 */
const TRAP_DEFS = [
  {
    time: '11:00', duration: 60, category: 'Trap: Shows Space, Says Full', maxUsers: 12, registered: 9,
    rules: { subscribe: { status: 400, message: 'This class is full. Join the standby list instead.' } },
  },
  {
    time: '13:00', duration: 45, category: 'Trap: Cannot Cancel', maxUsers: 14, registered: 12,
    rules: { unsubscribe: { status: 400, message: 'Too late to cancel. Please contact the studio.' } },
  },
  {
    time: '20:30', duration: 45, category: 'Trap: Waitlist Broken', maxUsers: 10, registered: 10,
    rules: { joinStandby: { status: 500, message: 'Standby list is temporarily disabled. Please try again later.' } },
  },
  {
    time: '21:30', duration: 45, category: 'Trap: Rate Limited', maxUsers: 16, registered: 5,
    rules: { subscribe: { status: 429, message: 'Too many sign-up attempts. Please wait a minute and try again.' } },
  },
]

// Rebuilt on every buildLessons(); maps trap lesson id -> { rules, category, date, time }
const trapRegistry = new Map()

/** Trap rule for a lesson id + op ('subscribe' | 'unsubscribe' | 'joinStandby' | 'leaveStandby'), or null. */
export function getTrapInfo(id, op) {
  const entry = trapRegistry.get(id)
  return entry?.rules?.[op] ?? null
}

/** Human-readable list of every trap lesson (for GET /__test/traps). */
export function listTraps() {
  return [...trapRegistry.entries()].map(([id, entry]) => ({
    id,
    date: entry.date,
    time: entry.time,
    category: entry.category,
    failures: Object.fromEntries(Object.entries(entry.rules).map(([op, rule]) => [op, rule])),
  }))
}

/** Friends whose invites always fail with a 500 (Tamar). */
export const TRAP_INVITE_FRIEND_IDS = new Set([78])

/**
 * Builds ~4 weeks of lessons starting from Monday of the current week.
 * Returns a Map keyed by lesson id.
 */
export function buildLessons(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const monday = addDays(today, -((today.getDay() + 6) % 7)) // current week's Monday

  const lessons = new Map()
  trapRegistry.clear()

  for (let dayIndex = 0; dayIndex < 28; dayIndex++) {
    const date = addDays(monday, dayIndex)
    const dateStr = toDateString(date)
    const dayOfWeek = date.getDay()
    const templates = TEMPLATES[dayOfWeek] ?? []

    templates.forEach(([time, duration, category, coachId, locationId, maxUsers], idx) => {
      const id = (dayIndex + 1) * 1000 + idx + 1

      // Deterministic fill mix per day so every day offers a spread of states:
      // first lesson nearly empty, middle one half-full, last one nearly full.
      // (Real HAR data averages ~60% fill with plenty of empty lessons.)
      const fillRatios = [0.15, 0.55, 0.9]
      const ratio = fillRatios[idx % fillRatios.length]
      let registered = Math.round(maxUsers * ratio) + (seeded(id, 2) ? 1 : 0)
      if (registered > maxUsers) registered = maxUsers
      if (registered < 0) registered = 0

      lessons.set(id, makeLessonObj({ id, date, dateStr, dayOfWeek, time, duration, category, coachId, locationId, maxUsers, today, registered }))
    })
  }

  // Trap lessons: four per week, all on Sunday (dayIndex 6, 13, 20, 27 — the
  // first day of each Sunday-start week, i.e. the grid's first column) so a
  // single column exercises every failure mode.
  for (const weekStart of [6, 13, 20, 27]) {
    const date = addDays(monday, weekStart)
    const dateStr = toDateString(date)
    TRAP_DEFS.forEach((trap, k) => {
      const id = 900000 + weekStart * 10 + k + 1
      lessons.set(id, makeLessonObj({
        id, date, dateStr, dayOfWeek: date.getDay(), time: trap.time, duration: trap.duration,
        category: trap.category, coachId: 3, locationId: 1, maxUsers: trap.maxUsers, today, registered: trap.registered,
      }))
      trapRegistry.set(id, { rules: trap.rules, category: trap.category, date: dateStr, time: trap.time })
    })
  }

  applyInitialUserState(lessons, today)
  return lessons
}

// Pre-book one upcoming lesson per day, and put the user on standby for a full lesson.
function applyInitialUserState(lessons, today) {
  const todayStr = toDateString(today)

  // byDate holds only natural (non-trap) lessons: trap lessons are booked/
  // placed explicitly below and must never be picked by the generic logic.
  const byDate = new Map()
  for (const lesson of lessons.values()) {
    if (trapRegistry.has(lesson.id)) continue
    if (!byDate.has(lesson.date)) byDate.set(lesson.date, [])
    byDate.get(lesson.date).push(lesson)
  }

  // Book the nearest upcoming "Cannot Cancel" trap lesson so the Leave flow
  // has a guaranteed failure to hit (falls back to the first one if all past).
  const cancelTraps = [...lessons.values()]
    .filter((l) => trapRegistry.has(l.id) && trapRegistry.get(l.id).rules.unsubscribe)
    .sort((a, b) => a.date.localeCompare(b.date))
  const cancelTarget = cancelTraps.find((l) => l.date >= todayStr) ?? cancelTraps[0]
  if (cancelTarget) {
    cancelTarget.user_booked = 500000 + cancelTarget.id
    cancelTarget.registered = Math.min(cancelTarget.max_users, cancelTarget.registered + 1)
    cancelTarget.free = Math.max(0, cancelTarget.max_users - cancelTarget.registered)
  }

  // Book a realistic handful of upcoming lessons — two, not one per day — so the
  // Bookings page and Leave flows have content without polluting the schedule.
  const upcomingDays = [...byDate.keys()]
    .filter((d) => d >= todayStr && (byDate.get(d) ?? []).length > 0)
    .sort()
  const bookTargets = []
  if (upcomingDays.length > 0) {
    const firstDay = byDate.get(upcomingDays[0])
    bookTargets.push(firstDay[Math.min(1, firstDay.length - 1)])
  }
  if (upcomingDays.length > 1) {
    bookTargets.push(byDate.get(upcomingDays[1])[0])
  }
  for (const target of bookTargets) {
    if (!target) continue
    // Real API semantics: user_booked is the schedule-user id when booked, 0 otherwise
    target.user_booked = 500000 + target.id
    target.registered = Math.min(target.max_users, target.registered + 1)
    target.free = Math.max(0, target.max_users - target.registered)
  }

  // Force one lesson to be full. It must land inside the current Sunday-start week,
  // because that is the range the SPA's weekly grid fetches. Preference order:
  //   1. today+2 when it is in this week AND has lessons (today+2 can spill into next
  //      week on Fri/Sat, or land on the empty Saturday on Thu)
  //   2. the last upcoming day this week that has lessons
  //   3. the last day this week that has lessons at all — a past full lesson is still
  //      valid for the "join a full class" flow when the week has no upcoming lessons
  //      (e.g. today is Saturday and the gym is closed).
  const sundayStr = toDateString(addDays(today, -today.getDay())) // JS getDay(): 0 = Sunday
  const weekEndStr = toDateString(addDays(today, -today.getDay() + 6))
  const inWeek = (d) => d >= sundayStr && d <= weekEndStr
  const hasLessons = (d) => (byDate.get(d) ?? []).length > 0
  const preferred = toDateString(addDays(today, 2))
  let fullDate = inWeek(preferred) && hasLessons(preferred) ? preferred : null
  if (!fullDate) {
    const upcoming = [...byDate.keys()].filter((d) => inWeek(d) && hasLessons(d) && d >= todayStr).sort()
    fullDate = upcoming[upcoming.length - 1] ?? null
  }
  if (!fullDate) {
    const any = [...byDate.keys()].filter((d) => inWeek(d) && hasLessons(d)).sort()
    fullDate = any[any.length - 1] ?? null
  }
  // Skip lessons already pre-booked above, so the full lesson stays joinable-adjacent
  // (user_booked === 0) exactly like the real full-class case.
  const candidates = fullDate ? (byDate.get(fullDate) ?? []).filter((l) => l.user_booked === 0) : []
  const fullLesson = candidates[0] ?? null
  if (fullLesson) {
    fullLesson.registered = fullLesson.max_users
    fullLesson.free = 0
    // Real API semantics: user_in_standby is the *current user's* standby entry id (0 = not on standby).
    // Placebo: lesson is full with other people already waiting, user is not on the list yet.
    fullLesson.user_in_standby = 0
    fullLesson.stand_by_position = null
    fullLesson.schedule_stand_by = [{ id: 600000 + fullLesson.id, first_name: 'Maya', last_name: 'Cohen' }]
  }
}

export function buildProfile() {
  return {
    id: SELF_USER.id,
    email: SELF_USER.email,
    first_name: SELF_USER.first_name,
    last_name: SELF_USER.last_name,
    full_name: SELF_USER.full_name,
    full_name_shorten: SELF_USER.full_name_shorten,
    last_name_shorten: SELF_USER.last_name_shorten,
    is_user: true,
    language: 'en',
    image: null,
    phone: '+972-50-1234567',
    gender: 'female',
    birthday: '1994-06-15',
    last_login: new Date().toISOString(),
    time_format_preferred: '24',
    boxes: [1],
    locations: [1, 2],
    activeLocationsBox: [1, 2],
    friend_connection: [
      {
        id: 9001, users_id: SELF_USER.id, friend_users_id: FRIENDS[0].id, status: 1,
        user: SELF_USER,
        friend_user: FRIENDS[0],
      },
      {
        id: 9002, users_id: SELF_USER.id, friend_users_id: FRIENDS[1].id, status: 1,
        user: SELF_USER,
        friend_user: FRIENDS[1],
      },
    ],
    users_boxes: [
      {
        box_fk: 1, locations_box_fk: 1,
        box: { id: 1, name: 'Suparbox' },
        locations_box: { id: 1, location: 'Downtown' },
      },
      {
        box_fk: 2, locations_box_fk: 2,
        box: { id: 2, name: 'Suparbox' },
        locations_box: { id: 2, location: 'North' },
      },
    ],
  }
}

export function buildFeed(lessons) {
  const now = new Date()
  const dayMs = 24 * 60 * 60 * 1000
  // Current calendar month — the window the feed's quota fields describe.
  const monthStart = toDateString(new Date(now.getFullYear(), now.getMonth(), 1))
  const monthEnd = toDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0))

  const boxMessage = [
    {
      id: 101,
      subject: 'New winter schedule is live',
      message: 'Check out the updated classes for the coming weeks. Early morning kickboxing now runs three times a week!',
      created_at: new Date(now.getTime() - 1 * dayMs).toISOString(),
      action: 'boxMessage',
      box: { id: 1, name: 'Suparbox Downtown', cloudinary_image: null },
    },
    {
      id: 102,
      subject: 'Holiday hours',
      message: 'We will operate on reduced hours during the upcoming holiday. Sunday classes start at 09:00.',
      created_at: new Date(now.getTime() - 3 * dayMs).toISOString(),
      action: 'boxMessage',
      box: { id: 1, name: 'Suparbox Downtown', cloudinary_image: null },
    },
    {
      id: 103,
      subject: 'New equipment at North',
      message: 'Fresh heavy bags and new mats have just arrived at the North branch. Come check them out!',
      created_at: new Date(now.getTime() - 5 * dayMs).toISOString(),
      action: 'boxMessage',
      box: { id: 2, name: 'Suparbox North', cloudinary_image: null },
    },
  ]

  // A friend invites the user to their next upcoming evening lesson
  const invited = [...lessons.values()]
    .filter((l) => l.date >= toDateString(now) && Number(l.time.slice(0, 2)) >= 17)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]

  const topPriorityItems = []
  if (invited) {
    topPriorityItems.push({
      id: 301,
      users_id: FRIENDS[0].id,
      friend_connection_id: 9001,
      schedule_id: invited.id,
      action: 'scheduleInvitation',
      created_at: new Date(now.getTime() - 0.5 * dayMs).toISOString(),
      schedule: invited,
      friend_connection: { user: FRIENDS[0], friend_user: FRIENDS[0] },
    })
  }

  // Sectioned cards, as the real API returns them (HAR 2026-11-29 / 2026-12-13).
  const notificationsItems = [
    {
      id: 302,
      users_id: SELF_USER.id,
      friend_connection_id: 9003,
      schedule_id: null,
      action: 'friendRequest',
      cardAction: 'friendRequest',
      swipeable: true,
      created_at: new Date(now.getTime() - 0.2 * dayMs).toISOString(),
      friend_connection: {
        id: 9003,
        users_id: PENDING_REQUEST_USER.id,
        friend_users_id: SELF_USER.id,
        status: 0,
        user: PENDING_REQUEST_USER,
      },
    },
    // Optimistic guess (unconfirmed): real club news may arrive as feed
    // section items with action 'boxMessage' — the real API no longer returns
    // the legacy flat boxMessage array above at all.
    {
      id: 104,
      users_id: SELF_USER.id,
      action: 'boxMessage',
      created_at: new Date(now.getTime() - 2 * dayMs).toISOString(),
      subject: 'New spin bikes arrived',
      message: 'Five new spin bikes have been added at the North branch. Book your spot early!',
      box: { id: 2, name: 'Suparbox North', cloudinary_image: null },
    },
  ]

  return {
    boxMessage,
    friendRequestAccepted: [],
    scheduleUserStatus: null,
    scheduleInvitation: topPriorityItems,
    standbyEntranceApproval: [],
    hokRefusal: [],
    topPriority: { items: topPriorityItems },
    notifications: { settings: { dots: false, cardType: 'single' }, items: notificationsItems },
    // Monthly lesson quota, as the real API returns it (HAR 2026-11-29 /
    // 2026-12-13): frequencyDetails = the current month's window and the
    // plan's allowance, leftUnit = what's left in it, displayedEndDate =
    // the window end. The unlimited membership has no quota fields, so
    // the bubble hides the block for it.
    memberships: {
      settings: { dots: false, cardType: 'single' },
      items: [
        {
          id: 7003, user_fk: 42, box_fk: 1, active: 1, mt_type: 'plan',
          sessions_on_purchase: null, sessions_left: null, start: null, end: null,
          displayedEndDate: monthEnd,
          frequencyDetails: { start: monthStart, end: monthEnd, frequency: 8, total_frequency: 8 },
          totalSessions: 8,
          leftUnit: 5,
          classCounts: { past_schedules: 3, future_schedules: 0, late_cancel_schedules: 0 },
          membership_types: MEMBERSHIPS.find((m) => m.id === 7003).membership_types,
        },
        {
          id: 7001, user_fk: 42, box_fk: 1, active: 1, mt_type: 'unlimited',
          sessions_on_purchase: null, sessions_left: null, start: null, end: null,
          membership_types: MEMBERSHIPS.find((m) => m.id === 7001).membership_types,
        },
      ],
    },
  }
}

// ---------------------------------------------------------------------------
// Gymbyst programming mirror (placebo).
//
// Mirrors the alarm worker's GET /gymbyst/workouts?date=... — the gym's
// published weekly training programming, synced into D1 by the extraction
// service. The real endpoint only exposes groups flagged public; private and
// internal groups exist here too so the filtering stays verifiable.
// The response shape must match shared/gymbyst.ts (the worker/SPA contract);
// this plain-JS server can't import it, so keep the two in sync by hand.
// Membership-type ids are opaque strings, like the real gym's; the names
// echo the mock's MEMBERSHIPS so the client-side "filter groups by my
// membership" flow is recognizable.
// ---------------------------------------------------------------------------

const GYMBYST_MT = {
  unlimited: { id: 'mt-unlimited', name: 'Unlimited' },
  classes: { id: 'mt-classes', name: '10 Classes' },
  monthly8: { id: 'mt-monthly8', name: 'Monthly 8' },
}

const GYMBYST_GROUPS = [
  { id: 'g-wod', name: 'WOD', description: 'The daily main session for the whole box', color: '#EF4444', sort_order: 0, is_default: 1, is_internal: 0, is_public_in_suparbox: 1, membership_types: [GYMBYST_MT.unlimited, GYMBYST_MT.classes, GYMBYST_MT.monthly8] },
  { id: 'g-strength', name: 'Strength', description: 'Barbell strength block, followed by accessories', color: '#6366F1', sort_order: 1, is_default: 0, is_internal: 0, is_public_in_suparbox: 1, membership_types: [GYMBYST_MT.monthly8, GYMBYST_MT.classes] },
  { id: 'g-endurance', name: 'Endurance', description: 'Aerobic-capacity sessions for competition prep', color: '#EAB308', sort_order: 2, is_default: 0, is_internal: 0, is_public_in_suparbox: 1, membership_types: [GYMBYST_MT.unlimited] },
  { id: 'g-hyrox', name: 'HYROX', description: 'Run-and-sweep conditioning blocks', color: '#fbd150', sort_order: 3, is_default: 0, is_internal: 0, is_public_in_suparbox: 1, membership_types: [GYMBYST_MT.classes, GYMBYST_MT.monthly8] },
  { id: 'g-kids', name: 'Kids', description: 'Youth classes', color: '#3B82F6', sort_order: 4, is_default: 0, is_internal: 0, is_public_in_suparbox: 0, membership_types: [] },
  { id: 'g-personal', name: 'Personal Training', description: 'One-on-one coaching programmes', color: '#22C55E', sort_order: 5, is_default: 0, is_internal: 0, is_public_in_suparbox: 0, membership_types: [] },
  { id: 'g-internal', name: 'Internal Testing', description: '', color: '#6B7280', sort_order: 6, is_default: 0, is_internal: 1, is_public_in_suparbox: 0, membership_types: [] },
]

const GYMBYST_WORKOUT_POOL = [
  { name: 'WOD', description: 'EMOM 20:00 — 12/9 cal row, 15/10 box jumps, 30/20 wall balls. Rest whatever is left.' },
  { name: '', description: 'Strength: back squat 5-5-5-5 @70-80%, build to a heavy single. Then 3x10 ring rows + 3x45s plank.' },
  { name: 'Metcon', description: 'For time: 800m run, 40 toes-to-bar, 30 burpees. Rx. Cap 25:00.' },
  { name: 'AMRAP Skills', description: 'AMRAP 15: 10 dumbbell snatch (22.5/15 kg), 12 box jumps (60/50 cm), 15 hanging leg raises.' },
  { name: '', description: 'Every 3:00 x 5: push press 8/6/6 @RPE 7. Finish: 4 rounds 200m farmer carry + 10 walk lunges each leg.' },
  { name: 'Tabata', description: 'Tabata 8 rounds: ski erg, go hard. Then 3x12 GHD sit-ups + side plank 2x30s each side.' },
  { name: 'Chipper', description: 'Chipper, teams of 2: 100 cal row, 80 wall ball, 60 cal bike, 40 burpees, 20 pull-ups.' },
  { name: 'Track', description: 'Intervals: 6x1200m @ zone 4, 90s walk recovery. Cool-out jog 10 min.' },
]

/**
 * Builds the worker's response body for the Sunday-start week containing
 * `dateStr` (YYYY-MM-DD): published, non-internal groups only, ordered by
 * day, then group sort_order, then slot order within the day.
 */
export function buildGymbystWeek(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`)
  const start = addDays(d, -d.getDay()) // Sunday
  const publicGroups = GYMBYST_GROUPS
    .filter((g) => g.is_public_in_suparbox === 1 && g.is_internal === 0)
    .sort((a, b) => a.sort_order - b.sort_order)

  const workouts = []
  for (let i = 0; i < 7; i++) {
    const dayStr = toDateString(addDays(start, i))
    for (const group of publicGroups) {
      // Default group posts every day; others get a stable 0-3 slots/day.
      const slots = Math.max(seeded(`${group.id}:${dayStr}`, 4), group.is_default ? 1 : 0)
      for (let slot = 0; slot < slots; slot++) {
        const workout = GYMBYST_WORKOUT_POOL[seeded(`${group.id}:${dayStr}:${slot}`, GYMBYST_WORKOUT_POOL.length)]
        workouts.push({
          workout_date: dayStr,
          group_name: group.name,
          group_color: group.color,
          group_description: group.description,
          membership_types: group.membership_types,
          name: workout.name,
          description: workout.description,
        })
      }
    }
  }

  return { week_start: toDateString(start), week_end: toDateString(addDays(start, 6)), workouts }
}

export { LOCATIONS, MEMBERSHIPS, FRIENDS, SELF_USER }