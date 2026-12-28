declare const __GOOGLE_CLIENT_ID__: string
declare const __GOOGLE_CLIENT_SECRET__: string
/** Obfuscated contact email injected at build time (see src/contactEmail.ts);
 *  null when VITE_CONTACT_EMAIL is unset. */
declare const __CONTACT_EMAIL__: { local: number[]; domain: string[] } | null

interface BeforeInstallPromptEvent extends Event {
  readonly prompt: () => Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface ImportMetaEnv {
  VITE_ALARM_WORKER_URL?: string
  /** Override the Arbox API base URL — point this at the local mock server for development. */
  VITE_ARBOX_BASE_URL?: string
  /** Gymbyst programming endpoint (served by the alarm worker at /gymbyst/workouts;
   *  the mock server mirrors it for local development). */
  VITE_GYMBYST_WORKER_URL?: string
}

interface Window {
  __swRegistration?: ServiceWorkerRegistration | null
}
