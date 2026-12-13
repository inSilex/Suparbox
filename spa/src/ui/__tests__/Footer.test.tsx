import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Footer } from '../Footer'

describe('Footer', () => {
  it('renders Privacy Policy alongside the install link when install is offered', () => {
    render(<Footer install={{ canOfferInstall: true, onOpenDialog: vi.fn() }} />)
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument()
    expect(screen.getByText('Install app')).toBeInTheDocument()
  })

  it('shows the Install app link and opens the dialog when clicked', () => {
    const onOpenDialog = vi.fn()
    render(<Footer install={{ canOfferInstall: true, onOpenDialog }} />)
    const link = screen.getByText('Install app')
    fireEvent.click(link)
    expect(onOpenDialog).toHaveBeenCalledTimes(1)
  })

  it('renders nothing when install cannot be offered (and no GitHub URL is set)', () => {
    // Pre-existing behavior: with no install entry and no GitHub URL the whole
    // footer — including the Privacy Policy link — is hidden.
    const { container } = render(<Footer install={{ canOfferInstall: false, onOpenDialog: vi.fn() }} />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing at all without an install entry or GitHub URL', () => {
    const { container } = render(<Footer />)
    expect(container.innerHTML).toBe('')
  })
})