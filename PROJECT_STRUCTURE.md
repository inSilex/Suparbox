# Project Structure: Suparbox

Suparbox is a web-based client for the Arbox scheduling service, allowing users to view weekly schedules, manage bookings, sync classes with Google Calendar, and automatically register for classes via push notifications.

## Tech Stack

- **Frontend**: React (v19), TypeScript, Vite (rolldown)
- **Styling**: CSS Modules (`*.module.css`)
- **Persistence**: IndexedDB (sync mappings, tokens, auto-signup data), localStorage (auth tokens, seen messages)
- **Service Worker**: Native SW for push notifications and background auto-signup
- **Cloud Worker**: Cloudflare Workers + D1 database for alarm scheduling and Web Push delivery

---

## Directory Overview

### 1. `spa/` — Main Web Application

The React frontend application built with Vite.

#### `src/api/`
API clients for external services.
- `arbox.ts`: Full Arbox API client — profiles, memberships, lessons, bookings, feed items. Includes type definitions and PKCE-based authentication.
- `googleCalendar.ts`: Google Calendar API client (events, calendars).
- `types.ts`: Shared TypeScript types across the app.

#### `src/hooks/`
Custom React hooks for shared logic.
- `useAuth.ts`: Authentication state management — profile/membership/location fetching with boot sequence and retry logic.
- `useBookings.ts`: Fetching and managing user classes/bookings; sync status tracking.
- `useFeed.ts`: Fetching news feed items (box messages).
- `useInvitations.ts`: Accepting/dismissing friend schedule invitations.
- `useSync.ts`: Google Calendar OAuth flow, sync/unsync per lesson, auto-sync on launch toggle.
- `useAlarms.ts`: Setting up and deleting push notification alarms for auto-signup lessons.

#### `src/lib/`
Utility libraries.
- `calendarEvents.ts`: Helpers for generating Google Calendar event payloads from Arbox lessons.
- `googleAuth.ts`: Google OAuth 2.0 PKCE flow utilities.
- `tokenRefresh.ts`: Refreshing expired Google access tokens using refresh tokens.

#### `src/services/`
Business logic and state persistence layer between API and UI.
- `calendarSyncService.ts`: Reconciles Arbox lessons with Google Calendar — creates new events, updates existing ones, deletes past lesson events. Respects cancelled/explicitly unsynced lessons.
- `calendarSyncUtils.ts`: Low-level Google Calendar event CRUD operations.
- `syncStorage.ts`: IndexedDB-based management of sync mappings (Arbox lesson ID → Google event ID), Google OAuth tokens, calendar IDs, auto-signup lessons, alarm UUIDs, and auto-signup attempt results. Includes cleanup of expired entries.
- `dbConfig.ts`: IndexedDB schema configuration — database name, version, store names.

#### `src/ui/`
React presentation layer components.
- `App.tsx`: Root component — manages tab navigation (Schedule, Bookings, Auto-Signup, News), orchestrates all hooks, handles auto-sync on launch, push notification subscription for alarms, and BroadcastChannel communication with the service worker.
- `WeeklySchedulePage.tsx`: Weekly class schedule grid (desktop) / day picker (mobile). Filter lessons by location using a dropdown in the top bar that extracts available locations from lesson data; subscribe/unsubscribe, join/leave standby, toggle auto-signup per lesson. Days without lessons show a muted dashed "No sessions" cell in the desktop grid.
- `BookingsPage.tsx`: Current and past bookings with Google Calendar sync controls — connect/disconnect, manual sync, sync-on-launch toggle, per-lesson sync status.
- `LoginPage.tsx`: Arbox authentication with MFA code flow, password mode fallback, rate-limit backoff UI.
- `NewsPage.tsx`: Club news and lesson invitations with accept/dismiss actions. Items new since the last launch get one short blink, and fresh content auto-opens this tab once (freshness bookkeeping lives in `useFeed.ts` + localStorage).
- `FriendInviteModal.tsx`: Modal for inviting friends to booked sessions (via React Portal).
- `SyncErrorModal.tsx`: Modal displayed when Google Calendar sync fails, showing lesson details and error message.
- `AutoSignupResultModal.tsx`: Displays auto-signup attempt results (success/failure) from the service worker.
- `AppErrorDisplay.tsx`: Context-aware error system using React Context — `useAppError()` hook for components to report errors with context labels; dismissible notifications in page header.
- `LoadingOverlay.tsx`: Full-screen loading indicator with progress bar and step labels during boot.
- `MenuBar.tsx` / `AppTabBar.tsx`: Navigation components (membership/location dropdowns, tab switching).
- `Footer.tsx`: App footer with PWA install prompt.

#### `src/sw.ts` — Service Worker
Handles push events for background auto-signup:
1. Receives push notification when alarm time arrives.
2. Fetches auto-signup lessons from IndexedDB matching the alarm time.
3. Subscribes each user to their lesson via the Arbox API (background, no browser tab needed).
4. On success: removes lesson from auto-signup list, syncs to Google Calendar if enabled, shows push notification ("Auto-signed up!").
5. On failure: records attempt result, shows push notification with error details.
6. `notificationclick` handler opens/focuses the app at the relevant schedule page.

#### `src/main.tsx`
Entry point — renders `<App />` into the `#root` DOM node and registers the service worker.

### 2. `spa/public/`
Static assets served directly (`logo.png`, `logo.ico`). The index HTML loads Google's GSI client script for OAuth.

### 3. `worker/` — Cloudflare Worker

Handles alarm scheduling and Web Push notification delivery.

#### `src/index.ts`
- **POST** `/`: Creates a pending alarm entry in D1 database with rounded alarm time (15-minute intervals). Validates alarm is within 14 days.
- **GET** `/`: Fetches all pending alarms ordered by alarm time.
- **DELETE** `/?uuid=...`: Deletes a specific alarm by UUID.
- **Scheduled trigger**: Runs periodically, queries alarms where `alarm_time <= now`, sends Web Push notifications via @pushforge/builder, then deletes processed alarms from D1.

### 4. `mock-server/` — Mock Arbox Server (dev only)

Zero-dependency Node HTTP server that mimics the Arbox API v2 endpoints used by the SPA, backed by placebo data (profile, memberships, locations, ~4 weeks of generated lessons, feed with news + a friend invitation). Bookings, standby, invites, and feed dismissal mutate in-memory state. Start with `npm run dev:mock`, or `npm run dev:mock-app` to run it alongside the SPA (which is preconfigured via `VITE_ARBOX_BASE_URL` in `spa/.env`). See `mock-server/README.md`.

### 5. `shared/` — Shared Types

Shared TypeScript interfaces between the SPA and Cloudflare Worker.
- `alarm.ts`: `AlarmRequest` interface (alarm_time, subscription_json, booking_json).

---

## Key Workflows

### Authentication & Boot Sequence
1. `LoginPage.tsx` handles login via MFA or password mode using Arbox API (`api/arbox.ts`) with PKCE flow. Tokens are persisted in IndexedDB and localStorage. Rate-limit backoff prevents brute-force attempts.
2. `useAuth.ts` loads tokens on mount, fetches profile/memberships/locations, retrieves feed data (news + invitations). A 5-second fallback timeout ensures the UI never gets stuck loading.

### Google Calendar Sync
1. User connects Google Calendar via OAuth 2.0 PKCE flow (`hooks/useSync.ts`).
2. On launch (if auto-sync enabled), `calendarSyncService.ts` reconciles Arbox lessons with Google Calendar events — creates new events for future lessons, updates existing ones, deletes past lesson events.
3. Mappings are stored in IndexedDB via `syncStorage.ts`. Cancelled or explicitly unsynced lessons are skipped on subsequent syncs. Expired entries are cleaned up automatically.

### Auto Registration (Auto-Signup)
1. User taps the auto-signup icon on a lesson from the weekly schedule (`WeeklySchedulePage.tsx`).
2. The app requests push notification permission and subscribes to Web Push via `pushManager`.
3. A push alarm is created via the Cloudflare Worker API (`hooks/useAlarms.ts`) — alarm time is calculated based on the lesson's `enable_registration_time` setting, rounded to 15-minute intervals.
4. When the alarm fires, the Cloudflare Worker triggers a Web Push notification. The service worker (`sw.ts`) receives the push event and:
   - Fetches auto-signup lessons from IndexedDB matching the alarm time.
   - Subscribes each user to their lesson via the Arbox API (runs in background).
   - On success: removes lesson from auto-signup list, syncs to Google Calendar if enabled, shows push notification ("Auto-signed up!").
   - On failure: records attempt result, shows push notification with error details.
5. Results are communicated back to the SPA via BroadcastChannel and IndexedDB — displayed in `AutoSignupResultModal.tsx`.

### Lesson Invitations
Lesson invitations from friends arrive through the feed API and are displayed on the News page. Users can accept (subscribing them to the lesson) or dismiss them via `useInvitations.ts`.

---

## Error Handling System

The app uses a React Context-based error system (`ui/AppErrorDisplay.tsx`) that provides context-aware, user-friendly messages for all Arbox backend communication errors:

- **`ErrorProvider`**: Wraps the app and manages global error state.
- **`useAppError()`**: Hook that components call to report errors with an optional context label (e.g., `showError('Failed', 'Join "Yoga"')`).
- **`AppErrorDisplay`**: Renders dismissible error notifications with context labels in the page header.

### Error Message Logic

| Condition | User-Facing Message |
|-----------|-------------------|
| HTTP 401/403 | "Authentication expired. Please log in again." |
| HTTP 429 | "Too many requests. Please wait a moment and try again." |
| Backend `messageToUser` array | First item's message text |
| Backend `messageToUser` string | The message directly |
| Other API error body | Parsed from response or generic fallback |

This applies to all user actions: subscribing/unsubscribing, joining/leaving waitlists, Google Calendar sync, auto-signup, and lesson invitations. Each error is tagged with a context label (e.g., `[Join "Yoga"]`, `Leave "Kickboxing"`) so users know which action triggered the error.

## Testing

See **[TESTING.md](TESTING.md)** — the two test layers (component state matrices with a stub client,
and integration tests against the mock server), mock-server HAR-fidelity rules, and conventions.
Run with `npm test` in `spa/`.
