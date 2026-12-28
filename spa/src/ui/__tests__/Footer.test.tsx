import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Footer } from '../Footer'
import * as contactEmail from '../../contactEmail'

describe('Footer', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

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

  it('renders Privacy Policy even when install cannot be offered', () => {
    // The install entry is conditional; the footer itself (and the Privacy
    // Policy link) always renders.
    render(<Footer install={{ canOfferInstall: false, onOpenDialog: vi.fn() }} />)
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument()
    expect(screen.queryByText('Install app')).not.toBeInTheDocument()
  })

  it('renders Privacy Policy without an install entry at all', () => {
    render(<Footer />)
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument()
  })

  it('renders the support and contact links when configured', () => {
    vi.stubEnv('VITE_SUPPORT_URL', 'https://buymeacoffee.com/suparbox')
    render(<Footer />)
    expect(screen.getByRole('link', { name: /support us/i })).toHaveAttribute('href', 'https://buymeacoffee.com/suparbox')
    // vitest.config.ts injects a dummy ENCODED address — this proves the
    // runtime decode: the plaintext exists nowhere before this href.
    expect(screen.getByText('Contact').closest('a')).toHaveAttribute('href', 'mailto:hello@suparbox.app')
  })

  it('hides the support and contact links when unset', () => {
    vi.stubEnv('VITE_SUPPORT_URL', '')
    // Simulates a build with VITE_CONTACT_EMAIL unset (the define is null).
    vi.spyOn(contactEmail, 'getContactEmail').mockReturnValue('')
    render(<Footer />)
    expect(screen.queryByRole('link', { name: /support us/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Contact')).not.toBeInTheDocument()
  })
})