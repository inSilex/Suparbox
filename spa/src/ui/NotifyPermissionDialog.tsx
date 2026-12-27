import { useEffect } from 'react'
import modalStyles from '../styles/modal.module.css'

/**
 * Explainer for auto-signup, shown *together with* the browser's native
 * permission prompt (same chrome as the install dialog). It carries no
 * action of its own — the user answers the browser's prompt, and the
 * caller closes the dialog as soon as that promise settles.
 */
export function NotifyPermissionDialog(props: {
  open: boolean
  onClose: () => void
}) {
  useEffect(() => {
    if (!props.open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [props.open, props.onClose])

  if (!props.open) return null

  return (
    <div className={modalStyles.inviteModalOverlay} onClick={props.onClose}>
      <div
        className={modalStyles.inviteModalInner}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notify-dialog-title"
      >
        <div className={modalStyles.inviteModalHeader}>
          <h3 id="notify-dialog-title" className={modalStyles.inviteModalTitle}>Notifications for auto-signup</h3>
          <button className={modalStyles.inviteModalClose} onClick={props.onClose} aria-label="Close">✕</button>
        </div>
        <p className={modalStyles.inviteModalSubtitle}>
          Auto-signup runs through browser notifications: the moment a lesson opens for
          registration, a push wakes Suparbox and signs you up automatically. Your browser
          will ask for notification permission — we need it to run the auto-signup.
        </p>
        <div className={modalStyles.installBody}>
          <div className={modalStyles.installHint}>
            Choose &ldquo;Allow&rdquo; in the browser&rsquo;s prompt — this message closes itself once you answer.
          </div>
        </div>
      </div>
    </div>
  )
}