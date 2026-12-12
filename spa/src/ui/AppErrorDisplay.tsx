import { createContext, useCallback, useContext } from 'react'
import { ToastProvider, useToast } from './Toasts'

export interface AppError {
  message: string
  context?: string
}

interface ErrorContextValue {
  /** Show an error as a fixed-position toast (the app-wide error feedback mechanism).
   *  `onClick`, when provided, makes the toast clickable (e.g. navigate to
   *  the page where the error can be resolved). */
  showError: (message: string, context?: string, onClick?: () => void) => void
}

const ErrorContext = createContext<ErrorContextValue>({
  showError: () => {},
})

export function useAppError() {
  return useContext(ErrorContext)
}

function ErrorBridge({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast()
  const showError = useCallback(
    (message: string, context?: string, onClick?: () => void) => showToast('error', message, context, onClick),
    [showToast]
  )
  return <ErrorContext.Provider value={{ showError }}>{children}</ErrorContext.Provider>
}

/**
 * App-wide error feedback. Wraps ToastProvider so every consumer of
 * `useAppError().showError` (and `createErrorHandler`) surfaces errors as
 * fixed-position toasts instead of inline boxes scattered across pages.
 */
export function ErrorProvider({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <ErrorBridge>{children}</ErrorBridge>
    </ToastProvider>
  )
}

/**
 * Maps an Arbox API error to a user-facing message and forwards it to
 * `showError` with an action context label (e.g. `Join "Yoga"`).
 */
export function createErrorHandler(showError: (msg: string, ctx?: string) => void) {
  return {
    handleApiError: useCallback((e: unknown, context: string) => {
      const err = e as Partial<{ message: string; status: number; bodyText: string }> & { message?: string }

      if (err?.status === 401 || err?.status === 403) {
        showError('Authentication expired. Please log in again.', context)
      } else if (err?.status === 429) {
        showError('Too many requests. Please wait a moment and try again.', context)
      } else if (err?.bodyText && err.status !== undefined) {
        try {
          const body = JSON.parse(err.bodyText)
          const msg = body?.error?.messageToUser || body?.message || body?.error?.message
          showError(Array.isArray(msg) ? msg[0]?.message || msg[0] : (msg || err.message), context)
        } catch {
          showError(err.bodyText, context)
        }
      } else if (err?.message && typeof err.message === 'string') {
        showError(err.message, context)
      } else {
        showError('An unexpected error occurred. Please try again.', context)
      }
    }, [showError])
  }
}