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
this. The mock server can force action endpoints to fail on demand (`POST /__test/behavior`, see
below) and carries baked-in "trap" lessons with guaranteed failure modes (see
`mock-server/README.md`), but only stubs can produce arbitrary *data shapes*. Hence both.

State is isolated per test via `resetMock()` (`beforeEach`), which calls `POST /__test/reset` on
the mock server (this also clears any forced behaviors).

---

## Test infrastructure

| File | Purpose |
|------|---------|
| `spa/src/test/fakeClient.ts` | `FakeArbox` — in-memory stub client with mutable lesson state, plus `apiError(status, message)` to build client-shaped error objects (`{ status, url, bodyText }` with an Arbox `messageToUser` body). |
| `spa/src/test/fixtures.ts` | One lesson factory per UI state (`makeLesson` + `joinable`, `full`, `booked`, `onStandby`, `past`, `locked`). |
| `spa/src/test/helpers.ts` | `makeClient()` (real client → mock server), `resetMock()`, `weekLessons()`, `currentWeekRange()` (Sunday-start ISO range, same as the SPA sends), `setBehavior()` / `getBehaviors()` (force action endpoints to fail via `/__test/behavior`), `isTrapLesson()` (excludes baked-in trap lessons when hunting natural ones). |
| `spa/src/lib/googleMock.ts` | The shared fetch-level mock core: every Google endpoint the app calls (`oauth2.googleapis.com` token/revoke, `www.googleapis.com/calendar/v3`). Scenarios: `refresh` `'ok' \| 'invalid-session'` (400 `invalid_grant`) \| `'server-error'` (transient 500), `exchange` `'ok' \| 'invalid-session'`, `events` `'ok' \| 'auth-error'` (401 `authError`). Non-Google URLs are delegated to an optional `passthrough` (browser mode) or throw (test mode). The handle records every call (`callsTo(fragment)`). Free of vitest imports so both consumers can use it. |
| `spa/src/test/googleMock.ts` | Vitest wrapper: `installGoogleMock(options)` → `vi.stubGlobal('fetch', …)` over the shared core; restore with `vi.unstubAllGlobals()`. |
| `spa/src/lib/googleDevMock.ts` | Dev-server browser variant of the same core (see the section below). |
| `spa/src/test/globalSetup.ts` | Boots/tears down the mock server for the whole run. |
| `spa/src/test/setup.ts` | jest-dom + fake-indexeddb + RTL cleanup after each test. |

Integration files share **one** mock server for the whole run (booted by `globalSetup`) and its
state is global — `resetMock()` in `beforeEach` clears it. Vitest therefore runs test files
**serially** (`fileParallelism: false` in `vitest.config.ts`): with the default file parallelism a
reset in one file could wipe state mid-sequence in another (this caused intermittent MFA-login
failures before it was pinned). New files that hit the mock inherit this constraint.

`FakeArbox` mirrors the mock server's semantics so a behavior verified in one layer holds in the
other:

- `user_booked` is the schedule-user **id** when booked, `0` otherwise.
- `user_in_standby` is the standby-entry **id** when on standby, `0` otherwise.
- `subscribeToLesson` rejects 400 on double-book and on full class; `joinStandby`/`leaveStandby`
  mutate `schedule_stand_by` accordingly.

Fixture lessons default to **today's date** so they always land inside the current Sunday-start week
grid (a fixed `today + N` can spill into next week when today is Fri/Sat — this bit us twice: once in
the mock's full-lesson placement, once in the `locked` fixture whose "tomorrow" fell outside the
grid on a Saturday). `locked` uses `enable_registration_time: 1` and picks tomorrow when it is still
inside the current week, otherwise late today — the registration window stays closed whenever the
suite runs.

---

## Successful lesson sync (happy path, dev server)

Verified end-to-end in a real browser against the mock Arbox server + the
in-browser Google mock:

1. `npm run dev:mock-app` (mock Arbox server + SPA), then open
   `http://localhost:5173/?googleMock=ok` and log in.
2. **Book a lesson first** — the mock schedule seeds no pre-booked lessons,
   and syncing only operates on the user's bookings. The current week is
   usually in the past (the generator starts at this week's Monday), so use
   **Schedule → Next week → Join** on a lesson.
3. **Connections → Connect Google** — simulated consent, lands connected
   (green dot).
4. Sync either way:
   - **Bookings tab → Sync** on a booked lesson: creates the calendar event
     (`POST …/calendars/<id>/events`) and the button flips to **Unsync**.
   - Or **Connections → Sync now**: syncs all still-unsynced bookings and
     shows **Sync complete**. Lessons already synced individually are
     skipped (reconcile is idempotent — no duplicate events).
5. Inspect what actually happened: `__suparboxGoogleDevMock.callsTo('/events')`
   lists every mocked Google call with method and URL.

Note: "Sync now" with zero booked lessons makes **no API calls at all** —
nothing to sync, no error. That is expected, not a broken mock.

---

## Local Google sync simulation (dev server)

The same mock the test suite uses can run in a real browser, so the full sync
+ error flows are testable locally **without real Google credentials** (the
dummy `VITE_GOOGLE_CLIENT_ID`/`SECRET` from `spa/.env` are enough):

1. `npm run dev:mock-app` (mock Arbox server + SPA).
2. Open the app with a scenario: `http://localhost:5173/?googleMock=invalid-session`
   (the choice persists in `localStorage` under `suparbox.googleMock`; `?googleMock=off` disables).
   **Note:** the scenarios only affect *existing* Google traffic — with no stored
   session there is nothing to fail, and connecting succeeds (the exchange is
   mocked healthy). The activation banner in the console prints the hint for
   the active scenario.
3. Log in, then **Connections → Google Calendar → Connect Google**. The consent
   screen is simulated: the app bounces back with a fake auth code that the
   mocked token endpoint exchanges, landing you in the connected state.
4. From the console:
   - `__suparboxGoogleDevMock.expireSession()` ages the stored access-token
     expiry, then **reload** — with the `invalid-session` scenario this drives
     the real `invalid_grant` path: the load-time refresh fails, the dead
     credentials are auto-cleared from IndexedDB (`SuparboxSyncDB →
     googleTokens` empty) and the error surfaces immediately (toast +
     Connections alert, card auto-expanded) — no sync attempt needed. A further
     reload shows a clean Disconnected state.
   - `setScenario('server-error')` flips to a transient 500 live: the same
     error surfaces, but the refresh token **survives** (not provably dead) and
     only **Dismiss** clears it.
   - `calls` / `callsTo(fragment)` show every mocked Google fetch.

Scenarios: `ok`, `invalid-session`, `server-error`, `event-auth-error`.
Everything is dev-only: the installer is behind `import.meta.env.DEV` and a
localStorage flag, and the production bundle contains none of it (verified by
`vite build` + bundle grep).

---

## Push & auto-signup (dev server)

The alarm flow spans four pieces: the **app** (toggle → subscribe → worker),
the **worker** (D1 + cron → web-push), the **service worker** (push event →
book via API → notify), and the **mock Arbox server** (booking target).

### How the mechanism works

1. **Toggle on** (`App.tsx`): asks notification permission, calls
   `pushManager.subscribe` with `VITE_VAPID_PUBLIC_KEY`, then POSTs
   subscription + lesson + membership to the alarm worker
   (`VITE_ALARM_WORKER_URL`). The worker stores a `pending_alarms` row (D1)
   with `alarm_time` rounded **up to the next 15-minute boundary** and returns
   it; the app mirrors lesson + `membership_id` + `alarm_time` into IDB
   (`SuparboxSyncDB → autoSignupLessons`, keyed by lesson id).
2. **Worker cron** (every 15 min): selects due rows, builds a VAPID-signed,
   aes128gcm-encrypted web-push request (`@pushforge/builder`; **endpoints must
   be HTTPS**) and POSTs it to the subscription's push-service endpoint, then
   deletes the row. The payload is intentionally empty — the push is a *wake-up
   signal*; all booking data lives in the SW's IDB.
3. **SW push handler** (`sw.ts → processAutoSignups`): reads the auth token +
   `autoSignupLessons` from IDB, and for every lesson whose `alarm_time` is due
   POSTs `/api/v2/scheduleUser/insert` (honours `VITE_ARBOX_BASE_URL`, so local
   testing hits the mock). Success → consume the IDB entry, record an attempt,
   optional Google calendar sync, broadcast `auto-signup-result`, notify.
   Failure → same, with the error recorded + surfaced.

### Setup

```bash
npm run dev:mock-app                                        # mock :8787 + SPA :5173
cd worker && npx wrangler dev --port 8788 --test-scheduled  # worker (:8787 is taken by the mock)
```

`worker/.dev.vars` (gitignored) holds the dev VAPID private key + contact email;
the matching public key is `VITE_VAPID_PUBLIC_KEY` in `spa/.env`, alongside
`VITE_ALARM_WORKER_URL=http://localhost:8788`. (`workerd`'s postinstall is
allow-listed via `allowScripts` in the root `package.json` — npm 12 blocks it
by default; without it `wrangler dev` has no runtime.)

### Browser flow, any browser (no push service needed)

1. Log in, pick a **future** lesson, toggle its auto-signup alarm **on**
   (grant the permission prompt). The IDB entry's `alarm_time` is ≥ ~15 min out.
2. Make it due immediately — console:
   ```js
   indexedDB.open('SuparboxSyncDB', 8).onsuccess = e => {
     const s = e.target.result.transaction('autoSignupLessons', 'readwrite').objectStore('autoSignupLessons');
     s.getAll().onsuccess = ev => ev.target.result.forEach(l => s.put({ ...l, alarm_time: new Date(Date.now() - 60e3).toISOString() }));
   };
   ```
3. Fire the flow — console (dev-only hook, behind `import.meta.env.DEV`):
   ```js
   navigator.serviceWorker.ready.then(r => r.active?.postMessage({ type: 'simulate-push' }));
   ```
4. Expect: system notification, the lesson booked (Bookings page / schedule),
   the IDB entry consumed, and a row in `autoSignupAttempts`.

   The notification arrives in two stages: a silent **“Signing you up…”** appears
   the moment the (network-bound) sign-up call starts, then the result —
   **“Auto-signed up!”** or **“Auto-signup failed”** — replaces it in place
   (same `signup-<id>` tag). This keeps a visible notification imminent after
   every push: WebKit gives the service worker 30 s to call
   `showNotification()` per push and **deletes the origin's push subscription
   after three silent pushes** — permission can't be re-asked without the
   user visiting Settings. Consequently *every* exit of the push handler
   notifies, including the divergence cases (no local alarms, nothing due,
   corrupt entries, unexpected errors), which show a tagged “Suparbox”
   status instead of staying silent.

   To exercise the failure/timeout shapes: DevTools → Network → **Offline**
   before firing step 3. The provisional notification still appears, and after
   the 15 s `AbortController` cap on the sign-up fetch a failure notification
   (“Sign-up timed out — …”) replaces it; the attempt is recorded with the
   error. (An instant network error skips the timeout and fails immediately.)

   In dev, `/sw.js` is served by a Vite middleware (`spa/vite.config.ts`) that
   transforms `src/sw.ts` on the fly — without it the request falls through to
   the SPA's index.html, SW registration fails on MIME type, and none of this
   can run. (It also means the SW honours `VITE_ARBOX_BASE_URL` like the app.)

The **real** push path works too with the worker running: keep the alarm set
with its future `alarm_time`, then `curl http://localhost:8788/__scheduled`
fires the cron; the worker pushes to the browser's real push service (Chrome →
FCM, Firefox → Mozilla autopush) and the open browser receives it. Use the
`simulate-push` hook for deterministic, offline testing instead.

### Worker-side, no browser

```bash
# Register an alarm with a fake subscription. The endpoint must be HTTPS
# (pushforge validates it, so a local http sink won't do); httpbin answers
# the 201 the worker treats as delivered:
curl -s -X POST http://localhost:8788/ -H 'Content-Type: application/json' -d '{
  "alarm_time": "2026-01-01T00:00:00.000Z",
  "subscription_json": "{\"endpoint\":\"https://httpbin.org/status/201\",\"keys\":{\"p256dh\":\"<base64url P-256 public key>\",\"auth\":\"<base64url 16 bytes>\"}}",
  "booking_json": "{\"lesson_id\":9002}"
}'
# Inspect pending alarms (also how you confirm a row was consumed):
curl -s http://localhost:8788/
# Fire the cron (wrangler --test-scheduled). Watch the wrangler log:
curl -s http://localhost:8788/__scheduled
#   → "Alarm triggered: …" + "Notification sent", and the row is deleted.
```

The mock also exposes `/__test/push-inbox` (POST records a web-push-shaped
request — VAPID header + base64 body — and replies 201 like a push service;
GET inspects, DELETE clears) for harnesses that act as a push service
themselves.

### Cron failure handling

The worker's cron isolates failures **per row** — one bad subscription can
neither abort the tick nor block the rows behind it (head-of-line blocking).
Each outcome is logged with its alarm id:

- **permanent → row deleted** (it could never succeed): unparseable
  `subscription_json`, push-build failures (invalid endpoint, malformed keys),
  and `404`/`410` from the push service — standard web-push semantics for an
  expired or rotated subscription.
- **transient → row kept** for the next tick: network-level fetch rejections
  (DNS, connection, TLS, push-service outage) and any other non-201 (`429`,
  `5xx`…). Error bodies are read as *text* — `response.json()` on a non-JSON
  body (empty, or HTML from a proxy) used to throw and poison the queue.
- **misconfigured `PUSH_PRIVATE_JWK`** fails the whole tick *before* any row is
  touched, with a clear error — per-row classification would otherwise delete
  every pending alarm one by one.

Verified locally by seeding each failure shape (crafted rows via
`wrangler d1 execute suparbox_alarms --local --command "INSERT INTO
pending_alarms …"`, then `curl /__scheduled`): mixed batches process
independently, a DNS-failing row at the head of the queue no longer blocks the
row behind it, and a bad VAPID key leaves every row intact (delivered again
once the key is restored).

---

## Install UI & platform detection (dev server)

The app gates lesson alarms by platform (`spa/src/lib/platform.ts`, dependency-free):

| Platform | Footer “Install app” link | Alarm toggle behaviour |
|---|---|---|
| iOS/iPadOS Safari tab | shown | blocked → install dialog (Share → Add to Home Screen); pre-16.4 shows an update warning |
| iOS home-screen app (16.4+) | hidden | normal flow (permission prompt on first alarm) |
| In-app webviews (Instagram, Facebook…) | shown | blocked → “Open in Safari” toast |
| Desktop Safari / Firefox | hidden | no push in tab → “can’t run lesson alarms” toast |
| Chromium (desktop + Android) | shown | native `beforeinstallprompt` button if available, else menu instructions |
| Firefox Android | shown | menu instructions (“Add to Home screen”) |

Detection is UA + `navigator.platform` + touch points (iPadOS 13+ masquerades as macOS Safari —
`MacIntel` + `maxTouchPoints > 0` is the only reliable signal) + display-mode media query.
Unit-pinned in `spa/src/lib/__tests__/platform.test.ts` with real-world UA strings.

### Manual checks (Chrome DevTools device emulation)

1. **iPhone**: DevTools → device toolbar → iPhone preset (sets iPhone UA). Reload, scroll to the
   footer → “Install app” link → dialog shows the three Share-sheet steps. Toggling an alarm while
   in the tab opens the dialog instead of failing silently.
2. **iPadOS in desktop mode**: iPad preset with “Request desktop site” — UA becomes macOS-like;
   detection still says iOS thanks to touch points. (DevTools iPad preset sets touch emulation.)
3. **Android Chrome**: Pixel preset → footer link → dialog with the address-bar/menu instructions;
   with enough engagement `beforeinstallprompt` fires and the dialog shows a working Install button.
4. **Desktop Safari/Firefox**: no UA override needed — use the real browser; footer link must be
   absent and the alarm toggle must explain why alarms can’t run there.
5. **Standalone**: after actually installing (or `chrome://` → the app window), the footer link
   disappears and alarms work normally.

Component behaviour (dialog content per platform, Escape/overlay close, “Don’t show this again”)
is covered by `spa/src/ui/__tests__/InstallDialog.test.tsx` and `Footer.test.tsx`.

---

## News freshness & auto-open (dev server)

Fresh club news and lesson invitations open the app directly on the News tab — once
per item — with one short blink on the card. The News tab badge counts only
lesson invitations; news is informational and never badges. State lives in
localStorage:

- `suparbox.seen.messages.v1` — dismissed news ids (✕); hidden from the News tab.
- `suparbox.feed.notified.v1` — `{news, invites}` ids already surfaced; suppresses
  repeat auto-open/animation. Ids are pruned when the backend stops returning them,
  so a re-appearing item is fresh again.

News stays visible after being surfaced until dismissed — "seen" only suppresses
auto-open/animation, it never hides.

**Retesting the blink/auto-open:** open `http://localhost:5173/?freshMock=1`.
While the parameter is present, every item the backend returns counts as fresh
(dismissed news excepted) and is never recorded as notified — the auto-open and
blink replay on every reload. Dev-only (`import.meta.env.DEV`); inert in
production builds. Without the parameter, re-test by clearing both localStorage
keys (or `localStorage.clear()`) and reloading.

The blink itself: fresh cards (news and lesson invitations alike) pulse once
in a soft warm amber and back — a single 1.2s cycle with a thin 1px ring
(`--fresh-blink-*` in `global.css`; amber, deliberately not the app accent).
It plays for everyone, `prefers-reduced-motion` included — a color tint pulse
involves no movement. Note the small card slide on hover is a separate,
unrelated effect (`.bookingCard:hover`).

## UI feedback convention (toasts)

All **transient** action feedback — sign-up success/failure, leave, waitlist, invites, login errors —
uses one mechanism: a fixed-position toast stack (`spa/src/ui/Toasts.tsx`, rendered once by
`ErrorProvider` at the app root, above the bottom tab bar).

- **Errors**: `useAppError().showError(message, context?)` or
  `createErrorHandler(showError).handleApiError(e, context)` — both surface as error toasts. No page
  renders its own inline error box for action failures anymore (the old `errorBox` usages in
  `WeeklySchedulePage`, `LoginPage` and `BookingsPage` were consolidated).
- **Successes**: `useToast().showToast('success', message)` — e.g. schedule actions report through
  `WeeklySchedulePage`'s `onFeedback(kind, lesson)` prop and `App` builds the message.
- Toasts auto-dismiss (success 3 s, error 6 s, info 4 s), stack up to 4, and can be dismissed
  manually. `context` renders as a small secondary line (the action label, e.g. `Join "Yoga"`).
- Google Calendar sync errors (auto-sync failure, OAuth failures, lesson sync/unsync, manual sync,
  disconnect) are toasts too — the old blocking `SyncErrorModal` was removed; lesson-specific errors
  carry their label via `context` (`Sync "Yoga"`). Dismissing a toast only hides the notification:
  a failed/expired Google session is dealt with permanently in Bookings → Google Calendar Sync,
  where the error auto-expands the section and offers **Reconnect** or **Dismiss** (Dismiss clears
  the stored credentials via `useSync.dismissSyncError`, so the error cannot recur on reload).
  When Google rejects the refresh token with `invalid_grant`, the expired path also auto-clears it.
- Deliberately **not** toasts: the login lockout countdown (persistent page state),
  `AutoSignupResultModal` (blocking dialog with structured content), and the feed banner.

When adding a new action: fire `showError`/`handleApiError` on failure and a success toast on
success — never a new inline box.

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
- Server failure (HTTP 500) → `onError('HTTP 500 …', 'Load schedule')` (toast channel), grid still renders.
- Empty week → `No sessions found for this day.` + exactly 7 day chips.
- `filterLocationId` filters lessons by `locations_box.id`.
- Lessons with `status !== 'active'` are never rendered (the real-API filter the mock once broke).

Interactions (each asserts the client call **and** the resulting UI transition after refetch):

- `Join` → `subscribeToLesson({ schedule_id, membership_user_id })` → row flips to `Leave`,
  `onFeedback('subscribed', lesson)` fires.
- `Join` fails 400 → `onError('This class is full…', 'Join "Joinable Class"')` (message + context).
- `Join` fails 429 → rate-limit message from `createErrorHandler`.
- `Leave` → `unsubscribeFromLesson({ schedule_user_id: <user_booked id>, schedule_id })` → row flips
  to `Join`, `onFeedback('unsubscribed', lesson)`.
- `Waitlist` on full lesson → `joinStandby` → row shows `Pending`, `onFeedback('standby-joined', …)`.
- `Pending` → `leaveStandby({ schedule_stand_by_id: <user_in_standby id> })` → row shows `Waitlist`,
  `onFeedback('standby-left', …)`.
- Locked lesson → `Locked` disabled, `Auto` fires `onAutoSignupToggle`, no subscribe happens.

### `LoginPage` (`LoginPage.test.tsx`, 7 tests)

- MFA mode (default): submit disabled without email; code request → 4-digit input appears;
  `onMfaLogin` receives `{ type, value, code, id }`.
- MFA rejected (400) → `Incorrect MFA code.` toast; code-request failure → friendly retry toast.
  (Rendered inside `ErrorProvider`, so the assertions run against the real toast viewport.)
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

### `NewsPage` (`NewsPage.test.tsx`, 12 tests)

- No messages + no invitations → renders nothing (null).
- News shows subject + club; dismissed ids are hidden; all-dismissed shows `All caught up`.
- Fresh items (in `freshNewsIds`) get the `feedItemFresh` class (one short blink); older items get neither. Fresh lesson invitations get the same class via `freshInviteIds`.
- Dismiss (✕) → `onDismissNews(id)`.
- Invitations: inviter name (`Invited by …`), `Accept` + `Dismiss` for open lessons,
  `Waitlist` instead of `Accept` when full, `Pending` when already on standby,
  busy set disables both buttons, and each action fires with the full invitation object.

### `useFeed` freshness bookkeeping (`useFeed.test.ts`, 6 tests)

- First fetch marks unseen news and not-yet-notified invitations fresh and records
  them in `suparbox.feed.notified.v1` (`{news, invites}`).
- On a later launch the same items are no longer fresh (no auto-open / animation).
- Dismissed news is excluded from fresh; `dismissNews` persists the id in
  `suparbox.seen.messages.v1`.
- Stored ids the backend no longer returns are pruned from both keys; a failed
  fetch leaves storage untouched.

### `Toasts` (`Toasts.test.tsx`, 6 tests)

- Success/error/info toasts render with their message; error shows its `context` line.
- Manual dismiss via the close button; auto-dismiss after 3 s (success) / 6 s (error).
- Stack caps at 4 visible toasts, dropping the oldest.

### Google Calendar sync errors (`googleSyncUi.test.tsx`, 4 tests)

Renders the real `App` with the app-shell hooks stubbed but `useSync`, `syncStorage`
(fake-indexeddb) and the toast system real; only the network is mocked (`googleMock`). Covers:

- the reported invalid-stored-session bug: expired access + refresh tokens in IndexedDB +
  auto-sync on → page load surfaces the "access expired" error as a **toast** (asserted inside the
  toast viewport, modal explicitly absent), with the settings alert offering Reconnect/Dismiss;
  **Dismiss permanently clears the stored credentials** (asserted in IndexedDB),
- `invalid_grant` from Google auto-clears the dead refresh token (no repeat failure per load),
- a failed OAuth code exchange surfaces a toast,
- legacy bare-literal storage keys (`'access_token'`/`'refresh_token'`) are migrated to the
  `dbConfig` constants on load and the migrated session syncs cleanly.

Seeding note: all Google storage keys now come from `dbConfig` constants
(`GOOGLE_ACCESS_TOKEN_KEY`, `GOOGLE_REFRESH_TOKEN_KEY`, …); the fixtures use those, and the
migration test seeds the old literals.

### Integration (`arbox.test.ts` + `smoke.test.ts`, 18 tests)

- Auth: password login returns tokens; MFA request → login round-trip; bad MFA session → 400;
  no token → 401.
- Lessons: week fetch returns only `status: 'active'` lessons with `HH:mm` times and numeric
  `user_booked` / `user_in_standby`.
- Full booking lifecycle: book → double-book 400 → leave → `user_booked` back to 0.
- Full class: subscribe 400; standby join → `user_in_standby` set and entry present in
  `schedule_stand_by` → leave → back to 0.
- `getUserClasses` returns only lessons with `user_booked !== 0`.
- Profile / memberships / locations / feed fetch; feed dismiss; friend invite (loose JSON body).
- Forced behaviors (`/__test/behavior`): a forced subscribe fails with the chosen status and
  Arbox-shaped `messageToUser` body, is consumed after `times` calls, rejects unknown ops, and is
  cleared by `resetMock()`.
- Baked-in trap lessons: each `Trap:` lesson (Sunday column) fails its action with the documented
  status (400 says-full, 400 cannot-cancel, 500 waitlist, 429 rate-limit), inviting Tamar (id 78)
  fails with 500, and `GET /__test/traps` lists them. Natural-lesson hunting filters traps out via
  `isTrapLesson()`.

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
  inside the current Sunday-start week — on *any* run day. Saturday has no lessons and Fridays are
  short, so the forced full-class placement needs the week-aware fallbacks in `data.js`.
- **Placebo values must come from the HAR, not invention**: `enable_registration_time` is 72 for
  most lessons and 0 for ~1 in 6 (HAR distribution) — a made-up 24 once locked nearly the whole
  schedule. Fill ratios stay in the real range (~15–90%), and the user's own bookings stay a
  realistic handful (2), not one per day.
- **Action endpoints honor `POST /__test/behavior`** (ops `subscribe`, `unsubscribe`, `joinStandby`,
  `leaveStandby`, `invite`): new action endpoints must check `consumeBehavior(op)` first so error
  toasts stay testable visually.
- If you change semantics, add or update an **integration test** pinning them — that's the layer
  whose job it is to catch drift between client and server.

### Quality gates

- `npm test` in `spa/` must pass (mock server boots automatically; no network access needed).
- `npx tsc --noEmit` covers test files (they live under `src/`) — keep them type-clean, including
  `noUnusedLocals`.
- `npm run build` must stay green.