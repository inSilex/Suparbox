import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { ToastProvider, useToast } from '../Toasts'

/** Minimal harness that exposes the toast API to the test. */
function Harness() {
  const { showToast } = useToast()
  const [n, setN] = useState(0)
  return (
    <div>
      <button onClick={() => showToast('success', 'Joined Yoga at 18:00')}>succeed</button>
      <button onClick={() => showToast('error', 'This class is full.', 'Join "Yoga"')}>fail</button>
      <button onClick={() => showToast('info', 'Sync started')}>info</button>
      <button onClick={() => { setN(n + 1); showToast('info', `ping ${n + 1}`) }}>ping</button>
    </div>
  )
}

function renderToasts() {
  return render(
    <ToastProvider>
      <Harness />
    </ToastProvider>
  )
}

describe('Toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows a success toast with its message', () => {
    renderToasts()
    fireEvent.click(screen.getByText('succeed'))
    expect(screen.getByText('Joined Yoga at 18:00')).toBeInTheDocument()
  })

  it('shows the context label under the error message', () => {
    renderToasts()
    fireEvent.click(screen.getByText('fail'))
    expect(screen.getByText('This class is full.')).toBeInTheDocument()
    expect(screen.getByText('Join "Yoga"')).toBeInTheDocument()
  })

  it('dismisses manually via the close button', () => {
    renderToasts()
    fireEvent.click(screen.getByText('fail'))
    fireEvent.click(screen.getByLabelText('Dismiss notification'))
    expect(screen.queryByText('This class is full.')).not.toBeInTheDocument()
  })

  it('auto-dismisses a success toast after 3 seconds', () => {
    renderToasts()
    fireEvent.click(screen.getByText('succeed'))
    expect(screen.getByText('Joined Yoga at 18:00')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect(screen.queryByText('Joined Yoga at 18:00')).not.toBeInTheDocument()
  })

  it('keeps an error toast alive for 6 seconds but not longer', () => {
    renderToasts()
    fireEvent.click(screen.getByText('fail'))
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText('This class is full.')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.queryByText('This class is full.')).not.toBeInTheDocument()
  })

  it('caps the visible stack at 4 toasts, dropping the oldest', () => {
    renderToasts()
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('ping'))
    // oldest (ping 1) dropped; the last four remain
    expect(screen.queryByText('ping 1')).not.toBeInTheDocument()
    expect(screen.getByText('ping 2')).toBeInTheDocument()
    expect(screen.getByText('ping 5')).toBeInTheDocument()
  })
})
