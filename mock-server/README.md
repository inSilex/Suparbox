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
- A few pre-booked lessons (one per upcoming day)
- One full class with you on standby (3rd lesson that shows as full)
- News feed messages and a friend schedule invitation from *Ori Levi*

All mutations (subscribe, unsubscribe, standby, invite, dismiss feed item)
are applied in memory and reflected in subsequent fetches. Restarting the
server resets state.

## Pointing the SPA at it

The SPA reads `VITE_ARBOX_BASE_URL` (see `spa/.env.example`). For local dev,
create `spa/.env` (gitignored):

```
VITE_ARBOX_BASE_URL=http://localhost:8787
```

When the variable is unset, the app talks to the real Arbox API as usual.

## Endpoints implemented

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/v2/whiteLabel/properties` | public |
| POST | `/api/v2/user/login` | public, accepts any credentials |
| POST | `/api/v2/mfa` | public, returns numeric mfa id; any 4-digit code accepted |
| POST | `/api/v2/user/mfa/login` | public, returns tokens |
| POST | `/api/v2/user/deviceToken` | |
| GET | `/api/v2/messagesCenter/count` | plain-text `75` (matches real API quirk) |
| GET | `/api/v2/user/profile` | includes `users_boxes`, `friend_connection` |
| GET | `/api/v2/user/feed` | `boxMessage` + `topPriority.items` (schedule invitation) |
| DELETE | `/api/v2/user/feed` | dismiss item by id |
| GET | `/api/v2/boxes/locations` | |
| GET | `/api/v2/boxes/:id/memberships/...` | |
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