import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import styles from '../styles/toasts.module.css'

export type ToastType = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  type: ToastType
  message: string
  context?: string
  /** When set, the toast is clickable (e.g. navigates to the relevant page). */
  onClick?: () => void
}

interface ToastContextValue {
  showToast: (type: ToastType, message: string, context?: string, onClick?: () => void) => void
  dismissToast: (id: number) => void
}

const DEFAULT_DURATION: Record<ToastType, number> = {
  success: 3000,
  error: 6000,
  info: 4000,
}

// Keep at most this many toasts on screen; older ones are dropped.
const MAX_VISIBLE = 4

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  dismissToast: () => {},
})

export function useToast() {
  return useContext(ToastContext)
}

let nextToastId = 1

/**
 * Fixed-position toast notifications — the single mechanism for transient
 * action feedback (sign-up success/failure, leave, waitlist, invites, …).
 * Errors and successes appear in the same spot, stack, auto-dismiss, and can
 * be dismissed manually. Rendered once via ErrorProvider (or standalone).
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const showToast = useCallback(
    (type: ToastType, message: string, context?: string, onClick?: () => void) => {
      const id = nextToastId++
      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE - 1)), { id, type, message, context, onClick }])
      timersRef.current.set(
        id,
        setTimeout(() => dismissToast(id), DEFAULT_DURATION[type])
      )
    },
    [dismissToast]
  )

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((t) => clearTimeout(t))
      timers.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div className={styles.toastViewport} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`${styles.toast} ${t.type === 'success' ? styles.toastSuccess : t.type === 'error' ? styles.toastError : styles.toastInfo} ${t.onClick ? styles.toastInteractive : ''}`}
            role={t.onClick ? 'button' : undefined}
            tabIndex={t.onClick ? 0 : undefined}
            onClick={t.onClick}
            onKeyDown={
              t.onClick
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      t.onClick!()
                    }
                  }
                : undefined
            }
          >
            <span className={styles.toastIcon} aria-hidden="true">
              {t.type === 'success' ? '✓' : t.type === 'error' ? '✕' : 'ℹ'}
            </span>
            <div className={styles.toastBody}>
              <div className={styles.toastMessage}>{t.message}</div>
              {t.context ? <div className={styles.toastContext}>{t.context}</div> : null}
            </div>
            <button
              type="button"
              className={styles.toastClose}
              aria-label="Dismiss notification"
              onClick={(e) => {
                // Don't trigger the toast's own action when dismissing.
                e.stopPropagation()
                dismissToast(t.id)
              }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}