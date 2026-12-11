# Testing Guide

How Suparbox is tested, what is covered today, and how to extend the suite consistently.

Run everything from the `spa/` workspace:

```bash
npm test              # vitest run — full suite, mock server auto-booted
npm run test:watch    # watch mode
```

Config: `spa/vitest.config.ts` — jsdom environment, `fake-indexeddb/auto`, jest-dom matchers,
and a global setup (`spa/src/test/globalSetup.ts`) that boots the mock Arbox server once per run
on port **8790** with zero latency. Tests that need it import helpers from `spa/src/test/helpers.ts`.

---

## Overall approach

The suite has **two layers**, and neither replaces the other:

### Layer 1 — Component state-matrix tests (`spa/src/ui/__tests__/`)

Every component is tested **in isolation** for *every state it can be in*: each user interaction ×
each server reply (success, 400, 429, 500, empty data, busy). This is the primary line of defense
for UI regressions.

Why a stub instead of the mock server: components receive their `client` via props, so tests inject
a fake whose methods return canned data or reject with canned errors. The mock server has a fixed
placebo state; only a stub can be driven into *arbitrary* replies on demand (e.g. "subscribe fails
with 429", "feed comes back empty").

Assertions are structural, never pixel-based: DOM role, visible text, enabled/disabled state, and
the exact arguments the component passed to the client. Class-name-scoped queries
(`[class*="weekGrid"]`) are used where the same content renders twice (desktop grid + mobile list);
Vitest's `css: false` mode keeps CSS-module class names as readable tokens, so these selectors are
stable.

### Layer 2 — Integration tests (`spa/src/test/arbox.test.ts`, `smoke.test.ts`)

The **real** `createArboxClient` talks to the **real** mock server over HTTP. This proves the client
and the server agree on response shapes and real-API semantics — the layer that caught the
`user_booked`-is-an-id (not a boolean) drift and the date-range string-compare bug. Stubs can't do
this; the mock server can't be driven into arbitrary errors on demand. Hence both.

State is isolated per test via `resetMock()` (`beforeEach`), which calls `POST /__test/reset` on
the mock server.

---

## Test infrastructure

| File | Purpose |
|------|---------|
| `spa/src/test/fakeClient.ts` | `FakeArbox` — in-memory stub client with mutable lesson state, plus `apiError(status, message)` to build client-shaped error objects (`{ status, url, bodyText }` with an Arbox `messageToUser` body). |
| `spa/src/test/fixtures.ts` | One lesson factory per UI state (`makeLesson` + `joinable`, `full`, `booked`, `onStandby`, `past`, `locked`). |
| `spa/src/test/helpers.ts` | `makeClient()` (real client → mock server), `resetMock()`, `weekLessons()`, `currentWeekRange()` (Sunday-start ISO range, same as the SPA sends). |
| `spa/src/test/globalSetup.ts` | Boots/tears down the mock server for the whole run. |
| `spa/src/test/setup.ts` | jest-dom + fake-indexeddb + RTL cleanup after each test. |

`FakeArbox` mirrors the mock server's semantics so a behavior verified in one layer holds in the
other:

- `user_booked` is the schedule-user **id** when booked, `0` otherwise.
- `user_in_standby` is the standby-entry **id** when on standby, `0` otherwise.
- `subscribeToLesson` rejects 400 on double-book and on full class; `joinStandby`/`leaveStandby`
  mutate `schedule_stand_by` accordingly.

Fixture lessons default to **today's date** so they always land inside the current Sunday-start week
grid (a fixed `today + N` can spill into next week when today is Fri/Sat — this bit us once).
`locked` uses `enable_registration_time: 1` with a lesson ≥ 1 day out, so the registration window
is provably closed regardless of when the suite runs.

---

## What is tested today

### `LessonCard` (`LessonCard.test.tsx`, 14 tests)

| State | Assertions |
|-------|-----------|
| Joinable (free spots) | `Join` enabled → fires `onSubscribe` |
| Full (free = 0) | `Waitlist` → fires `onJoinStandby` |
| Booked | `Leave` → fires `onUnsubscribe` |
| Booked + friends | also shows `Invite` → fires `onOpenInvite` |
| On standby | shows `Waitlist position #N`; `Pending` → fires `onLeaveStandby` |
| Past | renders **no** action buttons |
| Busy `subbing` / `joining` | `Joining…`, disabled |
| Busy `unsubbing` / `leaving` | `Leaving…`, disabled |
| Registration locked | `Locked` disabled + `Auto` button → fires `onToggleAutoSignup`; auto-signup active class applied |
| Info labels | bookings count `3 / 10`; waitlist count `+N waiting` |

### `WeeklySchedulePage` (`WeeklySchedulePage.test.tsx`, 13 tests)

Data states:

- Lessons render with category, coach, time; `scheduleBetweenDates` called once on mount.
- All five lesson states render side by side in one week.
- Server failure (HTTP 500) → error box containing `HTTP 500`, grid still renders.
- Empty week → `No sessions found for this day.` + exactly 7 day chips.
- `filterLocationId` filters lessons by `locations_box.id`.
- Lessons with `status !== 'active'` are never rendered (the real-API filter the mock once broke).

Interactions (each asserts the client call **and** the resulting UI transition after refetch):

- `Join` → `subscribeToLesson({ schedule_id, membership_user_id })` → row flips to `Leave`.
- `Join` fails 400 → `onError('This class is full…', 'Join "Joinable Class"')` (message + context).
- `Join` fails 429 → rate-limit message from `createErrorHandler`.
- `Leave` → `unsubscribeFromLesson({ schedule_user_id: <user_booked id>, schedule_id })` → row flips to `Join`.
- `Waitlist` on full lesson → `joinStandby` → row shows `Pending`.
- `Pending` → `leaveStandby({ schedule_stand_by_id: <user_in_standby id> })` → row shows `Waitlist`.
- Locked lesson → `Locked` disabled, `Auto` fires `onAutoSignupToggle`, no subscribe happens.

### `LoginPage` (`LoginPage.test.tsx`, 7 tests)

- MFA mode (default): submit disabled without email; code request → 4-digit input appears;
  `onMfaLogin` receives `{ type, value, code, id }`.
- MFA rejected (400) → `Incorrect MFA code.` shown; code-request failure → friendly retry message.
- Password mode: switch link, `onLogin({ email, password })`.
- 512 → `Incorrect login details.`; 429 → lockout countdown `Please try again in…`, email input
  and submit disabled. (`localStorage` is cleared between tests — lockout persists there.)

### `BookingsPage` (`BookingsPage.test.tsx`, 7 tests)

- Empty state message (and the hint to enable history).
- Past sessions hidden by default; `Show History` reveals them with a `Completed` badge.
- `Leave` → `onUnsubscribe(lesson)`; busy state shows disabled `Leaving…`.
- Bookings count label per session.
- Friend invite: `Invite` opens the modal, selecting a friend fires
  `onInviteFriend(lesson, friend_users_id)`.

### `NewsPage` (`NewsPage.test.tsx`, 11 tests)

- No messages + no invitations → renders nothing (null).
- Unseen news shows subject + club; seen ids are hidden; all-seen shows `All caught up`.
- Dismiss (✕) → `onDismissNews(id)`.
- Invitations: inviter name (`Invited by …`), `Accept` + `Dismiss` for open lessons,
  `Waitlist` instead of `Accept` when full, `Pending` when already on standby,
  busy set disables both buttons, and each action fires with the full invitation object.

### Integration (`arbox.test.ts` + `smoke.test.ts`, 14 tests)

- Auth: password login returns tokens; MFA request → login round-trip; bad MFA session → 400;
  no token → 401.
- Lessons: week fetch returns only `status: 'active'` lessons with `HH:mm` times and numeric
  `user_booked` / `user_in_standby`.
- Full booking lifecycle: book → double-book 400 → leave → `user_booked` back to 0.
- Full class: subscribe 400; standby join → `user_in_standby` set and entry present in
  `schedule_stand_by` → leave → back to 0.
- `getUserClasses` returns only lessons with `user_booked !== 0`.
- Profile / memberships / locations / feed fetch; feed dismiss; friend invite (loose JSON body).

### Intentionally not tested

- **Google Calendar sync flows** — external dependency, out of scope (the sync section renders, but
  connect/sync behaviors are not asserted).
- **Pixel/screenshot testing** — deliberately avoided; structural assertions only.
- **Service worker / push / auto-signup background wake** — platform behavior, not UI state.

---

## How to extend, consistently

### Adding a state to an existing component

1. **New lesson state?** Add a factory in `fixtures.ts` (`export const myState = (o = {}) => makeLesson({ ...defaults, ...o })`) with a one-line comment saying which UI state it produces. Keep dates relative to *today*.
2. **New server reply?** Use `apiError(status, message)` with `mockRejectedValue` on the specific
   `FakeArbox` method. Prefer real Arbox statuses (400/401/403/404/429/512) and realistic
   `messageToUser` text.
3. **Write the test as a pair of assertions**: what the user sees *and* what the client was called
   with (`toHaveBeenCalledWith({ ...exact args... })`). For mutation flows, also assert the UI
   transition after the component refetches (the fake mutates state, so the refetch shows the new
   state — no extra stubbing needed).
4. **Scope to the desktop grid** with the `grid(container)` helper in
   `WeeklySchedulePage.test.tsx` (copy the pattern) whenever the same lesson renders twice
   (desktop + mobile), and locate rows by their visible category name.

### Adding a component test file

- Location: `spa/src/ui/__tests__/<Component>.test.tsx`.
- Render with a `FakeArbox` (or prop overrides) — never the real mock server; integration belongs
  in `src/test/arbox.test.ts`.
- Follow the existing file shape: `describe` per state group (`— data states`, `— interactions`,
  `— busy states`), one `it` per state, `beforeEach` for anything persisted (localStorage).
- Assert by role and visible text first (`getByRole('button', { name: 'Join' })`); fall back to
  `[class*="…"]` scoping only to disambiguate duplicated subtrees.

### Changing the mock server

Treat `hars/` (gitignored captures) as the source of truth. Rules that exist because we broke them
once:

- **Payload shapes must match the HAR exactly.** `user_booked` / `user_in_standby` are ids (0 when
  inactive), never booleans. Lessons need `status: 'active'` and `time`/`end_time` as `HH:mm`
  (no seconds) or the weekly grid filters them out.
- **`parseJsonLoose` only accepts objects/arrays/numbers** — an endpoint that "returns ok" must
  wrap it (`{ data: 'ok' }`), or the real client throws `Response was not JSON`.
- **Compare date portions, never full ISO strings against `YYYY-MM-DD`** —
  `'2026-12-07' >= '2026-12-07T00:00:00Z'` is false (prefix rule).
- **Placebo state must be reachable by the SPA**: anything the weekly grid should show must sit
  inside the current Sunday-start week.
- If you change semantics, add or update an **integration test** pinning them — that's the layer
  whose job it is to catch drift between client and server.

### Quality gates

- `npm test` in `spa/` must pass (mock server boots automatically; no network access needed).
- `npx tsc --noEmit` covers test files (they live under `src/`) — keep them type-clean, including
  `noUnusedLocals`.
- `npm run build` must stay green.