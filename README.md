# Suparbox

A web application for managing Arbox fitness class schedules with Google Calendar sync and automatic registration.

[Live Site: https://suparbox.pages.dev/](https://suparbox.pages.dev/)

## Features

- **Schedule View**: Browse upcoming classes in a responsive weekly grid or mobile day-picker view; subscribe, join waitlists, and switch between memberships and locations.
- **Google Calendar Sync**: Automatically sync future lessons to your Google Calendar on launch, with per-lesson manual control.
- **Auto Registration**: Select lessons for automatic signup — when registration opens, a push notification wakes the service worker which registers you in the background without needing the app open.
- **Privacy-Aware**: Everything runs locally in your browser. The only external communication is through a Cloudflare Worker that delivers Web Push notifications to trigger auto-signup.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Vite (rolldown) |
| Styling | CSS Modules (`*.module.css`) |
| Persistence | IndexedDB (sync mappings, tokens, auto-signup data), localStorage (auth tokens, seen messages) |
| Service Worker | Native SW for push notifications and background auto-signup |
| Cloud Worker | Cloudflare Workers + D1 database for alarm scheduling and Web Push delivery |

For a detailed breakdown of the codebase, see [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md).
For testing strategy, coverage, and how to extend the suite, see [TESTING.md](./TESTING.md).

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)

### Installation

1. Install dependencies:
    ```bash
    npm install
    ```

2. Create a `.env` file with your credentials:
    ```
    VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
    VITE_GOOGLE_CLIENT_SECRET=your-client-secret
    VITE_VAPID_PUBLIC_KEY=your-vapid-public-key
    VITE_ALARM_WORKER_URL=https://your-worker-domain.workers.dev
    # For local development, use:
    # VITE_ALARM_WORKER_URL=http://127.0.0.1:8787
    ```

### Development

```bash
npm run dev          # Runs both spa and worker in parallel
npm run dev:spa      # Frontend only
npm run dev:worker   # Worker only
```

### Build & Deploy

```bash
npm run build        # Build the SPA (Cloudflare Pages)
npm run deploy       # Build + deploy the Cloudflare Worker
```

## License

This project is licensed under the Creative Commons Attribution-NonCommercial 4.0 International License (CC BY-NC 4.0).

See the LICENSE file for details.
