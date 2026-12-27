import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import componentStyles from '../styles/components.module.css'
import styles from '../styles/modal.module.css'

/**
 * Confirmation dialog for destructive actions (currently: leaving a lesson).
 * Reuses the invite modal's overlay/panel chrome; Escape or a click on the
 * overlay cancels. Portaled to body so it sits above everything.
 */
export function ConfirmDialog(props: {
  title: string
  body?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onClose: () => void
}) {
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') props.onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [props.onClose])

  return createPortal(
    <div className={styles.inviteModalOverlay} onClick={props.onClose}>
      <div
        className={styles.inviteModalInner}
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.inviteModalHeader}>
          <h3 className={styles.inviteModalTitle}>{props.title}</h3>
        </div>
        {props.body && <p className={styles.inviteModalSubtitle}>{props.body}</p>}
        <div className={styles.confirmActions}>
          <button className={componentStyles.btn} onClick={props.onClose}>
            {props.cancelLabel ?? 'Cancel'}
          </button>
          <button
            className={`${componentStyles.btn} ${componentStyles.btnUnsubscribe}`}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}