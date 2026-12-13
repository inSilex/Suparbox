import { useEffect, type ReactNode } from 'react'
import modalStyles from '../styles/modal.module.css'
import type { PlatformInfo } from '../lib/platform'

interface InstallDialogProps {
  open: boolean
  onClose: () => void
  /** "Don't show this again" — hides the passive footer entry point. */
  onDismiss: () => void
  /** True when Chromium handed us a beforeinstallprompt event we can fire. */
  promptAvailable: boolean
  /** Fires the native install prompt (Chromium only). */
  onInstall: () => void
  platform: PlatformInfo
}

/** The iOS share-sheet glyph: a box with an arrow leaving through the top. */
function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={{ verticalAlign: '-2px', marginRight: 6 }}>
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  )
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className={modalStyles.installStep}>
      <span className={modalStyles.installStepNumber}>{n}</span>
      <span>{children}</span>
    </li>
  )
}

export function InstallDialog({ open, onClose, onDismiss, promptAvailable, onInstall, platform }: InstallDialogProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  let title = 'Install Suparbox'
  let subtitle: string
  let body: ReactNode

  if (platform.isIOS) {
    subtitle = 'On iPhone and iPad, lesson alarms only work when Suparbox is installed as an app. It takes a few seconds:'
    body = (
      <>
        {platform.isInAppBrowser && (
          <div className={modalStyles.installNote}>
            This page is open inside another app. Use its menu or Share button and choose
            <strong> &ldquo;Open in Safari&rdquo; </strong>
            first, then come back and follow the steps below.
          </div>
        )}
        <ol className={modalStyles.installSteps}>
          {platform.isInAppBrowser && <Step n={1}>Open this page in Safari</Step>}
          <Step n={platform.isInAppBrowser ? 2 : 1}>
            Tap the Share button <ShareIcon />
          </Step>
          <Step n={platform.isInAppBrowser ? 3 : 2}>
            Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>
          </Step>
          <Step n={platform.isInAppBrowser ? 4 : 3}>
            Tap <strong>&ldquo;Add&rdquo;</strong> in the top-right corner
          </Step>
        </ol>
        {platform.iosVersionAtLeast16_4 === false ? (
          <div className={`${modalStyles.installNote} ${modalStyles.installNoteWarning}`}>
            Lesson alarms need <strong>iOS 16.4 or newer</strong>. This device is running an older
            version, so alarms can&rsquo;t work here yet.
          </div>
        ) : (
          <div className={modalStyles.installNote}>
            After installing, open Suparbox from its new home-screen icon and turn on the alarm for
            any lesson — that&rsquo;s when iOS asks permission to send notifications.
          </div>
        )}
      </>
    )
  } else if (platform.isChromium) {
    if (promptAvailable) {
      title = 'Install Suparbox'
      subtitle = 'Install Suparbox for the full app experience — it opens like a native app, right from your desktop or home screen.'
      body = (
        <>
          <button className={modalStyles.installPrimaryButton} onClick={onInstall}>
            Install
          </button>
          <div className={modalStyles.installHint}>Your browser will ask you to confirm.</div>
        </>
      )
    } else {
      subtitle = 'Your browser hasn’t offered the automatic install yet — you can also do it manually:'
      body = (
        <ol className={modalStyles.installSteps}>
          <Step n={1}>Open the browser menu <strong>(⋮)</strong></Step>
          <Step n={2}>
            Choose <strong>&ldquo;Install app&rdquo;</strong> — on Android it may say{' '}
            <strong>&ldquo;Add to Home screen&rdquo;</strong>
          </Step>
        </ol>
      )
    }
  } else if (platform.isFirefoxAndroid) {
    subtitle = 'Lesson alarms work in Firefox without installing. For quick access, add Suparbox to your home screen:'
    body = (
      <ol className={modalStyles.installSteps}>
        <Step n={1}>Tap the menu <strong>(⋮)</strong></Step>
        <Step n={2}>
          Tap <strong>&ldquo;Add to Home screen&rdquo;</strong> (or <strong>&ldquo;Install&rdquo;</strong>)
        </Step>
      </ol>
    )
  } else {
    // Fallback for anything unusual: no link should normally lead here.
    subtitle = 'Add Suparbox to your home screen or dock from your browser’s menu for quick access.'
    body = (
      <div className={modalStyles.installNote}>
        Lesson alarms work in your browser — installing is optional and just gives you a
        home-screen icon.
      </div>
    )
  }

  return (
    <div className={modalStyles.inviteModalOverlay} onClick={onClose}>
      <div
        className={modalStyles.inviteModalInner}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-dialog-title"
      >
        <div className={modalStyles.inviteModalHeader}>
          <h3 id="install-dialog-title" className={modalStyles.inviteModalTitle}>{title}</h3>
          <button className={modalStyles.inviteModalClose} onClick={onClose} aria-label="Close">✕</button>
        </div>
        <p className={modalStyles.inviteModalSubtitle}>{subtitle}</p>
        <div className={modalStyles.installBody}>{body}</div>
        <div className={modalStyles.installFooterRow}>
          <button
            className={modalStyles.installDismissButton}
            onClick={() => { onDismiss(); onClose() }}
          >
            Don&rsquo;t show this again
          </button>
        </div>
      </div>
    </div>
  )
}