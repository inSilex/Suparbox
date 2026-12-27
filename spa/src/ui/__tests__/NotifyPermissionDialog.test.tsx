import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NotifyPermissionDialog } from '../NotifyPermissionDialog'

let onClose: () => void

beforeEach(() => {
  onClose = vi.fn(() => {})
})

function renderDialog(open = true) {
  return render(<NotifyPermissionDialog open={open} onClose={onClose} />)
}

describe('NotifyPermissionDialog', () => {
  it('renders nothing when closed', () => {
    renderDialog(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('explains the prompt and tells the user to allow in the browser', () => {
    renderDialog()
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toMatch(/notification permission/i)
    expect(dialog.textContent).toMatch(/Allow/)
    // purely informational — no action buttons of its own
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
  })

  it('cancels via the close button, overlay click, and Escape', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('dialog').parentElement!) // overlay
    expect(onClose).toHaveBeenCalledTimes(2)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})