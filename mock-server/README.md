# Suparbox Mock Arbox Server

A zero-dependency Node server that mimics the Arbox API v2 endpoints used by the
SPA, backed entirely by placebo data. Useful for frontend development without
touching the real Arbox backend.

## Run it

```bash
# From the repo root — starts the mock server and the SPA together,
# with the SPA preconfigured to talk to the mock (via spa/.env):
npm run dev:mock-app

# Or just the server:
npm run dev:mock
```

The server listens on `http://localhost:8787` (override with `MOCK_PORT`).
Simulated network latency defaults to 150 ms (override with `MOCK_LATENCY_MS=0`).

## Logging in

Any credentials work:

- **MFA mode**: enter any email, then any 4-digit code.
- **Password mode**: enter any email + password.

You are logged in as *Maya Cohen* (demo user), with:

- 2 club locations (Downtown / North) and an "Unlimited" membership
- ~4 weeks of generated lessons (empty on Saturdays, shorter on Fridays)
- A deterministic fill mix per day — first lesson nearly empty, middle one
  half-full, last one nearly full (real HAR data averages ~60% fill) — so there
  are always joinable lessons in every spread of fullness
- Registration windows copied from the HAR: most lessons open 72h before class
  (distant ones show `Locked`, like the real app); ~1 in 6 lessons has window 0
  and stays joinable at any distance
- Two pre-booked upcoming lessons (a realistic handful, not one per day)
- Full classes every week, including one you are *not* booked into (others are
  already waiting) placed inside the current week no matter what day it is — so
  join/waitlist flows are always exercisable
- News feed messages and a friend schedule invitation from *Ori Levi*

All mutations (subscribe, unsubscribe, standby, invite, dismiss feed item)
are applied in memory and reflected in subsequent fetches. Restarting the
server resets state.

## Forcing failures (visual testing of error states)

The `/__test/behavior` control makes any action endpoint fail on demand, so
every error toast/state can be checked visually without hunting for the right
lesson:

```bash
# Next subscribe attempt fails with a 429
npm run dev:mock   # (or against any running mock on :8787)
curl -s -X POST http://localhost:8787/__test/behavior \
  -H 'content-type: application/json' \
  -d '{"op": "subscribe", "status": 429, "message": "Mock-forced rate limit."}'

# Inspect / clear forced behaviors
curl -s http://localhost:8787/__test/behavior
curl -s -X DELETE http://localhost:8787/__test/behavior
```

- Ops: `subscribe` | `unsubscribe` | `joinStandby` | `leaveStandby` | `invite`
- `times` (default 1) — how many consecutive calls fail before normal behavior resumes
- `status` (default 400), `message` (default a descriptive placebo string)
- Errors use the real Arbox shape (`error.messageToUser[0].message`), so the
  SPA's error parser treats them exactly like server errors
- `POST /__test/reset` (and server restart) clears everything

## Baked-in trap lessons (clickable failure modes)

For failures you want to trigger by clicking alone — no curl step — every week's
**Sunday** column carries four lessons whose category names start with `Trap:`.
They are deliberately unrealistic on purpose, and always fail the same way:

| Lesson | Looks like | Actually does |
|--------|-----------|---------------|
| `Trap: Shows Space, Says Full` | 3 free spots | Join → **400** "This class is full…" |
| `Trap: Cannot Cancel` | pre-booked by you | Leave → **400** "Too late to cancel…" |
| `Trap: Waitlist Broken` | full (waitlist UI) | Join standby → **500** "Standby list is temporarily disabled…" |
| `Trap: Rate Limited` | plenty of space | Join → **429** "Too many sign-up attempts…" |

Inviting the friend **Tamar Avrahami** always fails with a **500** too — the
other friends invite normally.

`GET /__test/traps` lists every trap lesson (id, date, failure modes) for
discovery. Integration tests use `isTrapLesson()` (helpers) to exclude traps
when hunting for natural lessons, and a dedicated describe block asserts each
trap's exact status code.

## Pointing the SPA at it

The SPA reads `VITE_ARBOX_BASE_URL` (see `spa/.env.example`). For local dev,
create `spa/.env` (gitignored):

```
VITE_ARBOX_BASE_URL=http://localhost:8787

# Optional dummy Google values so local UI testing doesn't hit
# "VITE_GOOGLE_CLIENT_ID not set" errors. Real Google flows
# (OAuth consent, refresh) need real credentials.
VITE_GOOGLE_CLIENT_ID=dummy-local-client-id
VITE_GOOGLE_CLIENT_SECRET=dummy-local-client-secret
```

When the variable is unset, the app talks to the real Arbox API as usual.
(If you skip the Google vars entirely, `npm run dev`/`vite` in `serve` mode
falls back to the same dummy values with a console warning — but a production
build without them disables Google Calendar sync in the UI.)

## Endpoints implemented

| Method | Path | Notes |
|--------|------|-------|
| POST | `/__test/reset` | rebuild pristine placebo state; public |
| POST | `/__test/behavior` | force the next N calls of an action to fail; public |
| GET | `/__test/behavior` | list current forced behaviors; public |
| DELETE | `/__test/behavior` | clear all forced behaviors; public |
| GET | `/__test/traps` | list baked-in trap lessons and their failure modes; public |
| POST | `/api/v2/whiteLabel/properties` | public |
| POST | `/api/v2/user/login` | public, accepts any credentials |
| POST | `/api/v2/mfa` | public, returns numeric mfa id; any 4-digit code accepted |
| POST | `/api/v2/user/mfa/login` | public, returns tokens |
| POST | `/api/v2/user/deviceToken` | |
| GET | `/api/v2/messagesCenter/count` | plain-text `75` (matches real API quirk) |
| GET | `/api/v2/user/profile` | includes `users_boxes`, `friend_connection` |
| GET | `/api/v2/user/feed` | `boxMessage` + `topPriority.items` (schedule invitation) + `memberships` (monthly quota) |
| DELETE | `/api/v2/user/feed` | dismiss item by id |
| GET | `/api/v2/boxes/locations` | |
| GET | `/api/v2/boxes/:id/memberships/...` | |
| GET | `/api/v2/translations/:lang` | UI wording (monthly-lesson strings for the profile bubble) |
| POST | `/api/v2/schedule/weekly` | |
| POST | `/api/v2/schedule/betweenDates` | lessons filtered by date range |
| POST | `/api/v2/schedule/getUserClasses` | booked lessons, honors `direction` |
| POST | `/api/v2/scheduleUser/insert` | subscribe; errors when already booked or full |
| POST | `/api/v2/scheduleUser/delete` | unsubscribe |
| POST | `/api/v2/scheduleStandBy/insert` | join standby |
| POST | `/api/v2/scheduleStandBy/delete` | leave standby |
| POST | `/api/v2/userToUser/schedule/invite` | always succeeds |

All protected endpoints require an `accesstoken` header (any value) and return
CORS headers so the Vite dev server can call them cross-origin.