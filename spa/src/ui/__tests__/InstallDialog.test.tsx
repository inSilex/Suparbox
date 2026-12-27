import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { InstallDialog } from '../InstallDialog'
import type { PlatformInfo } from '../../lib/platform'

function platformInfo(over: Partial<PlatformInfo> = {}): PlatformInfo {
  return {
    isIOS: false,
    isStandalone: false,
    iosVersion: null,
    iosVersionAtLeast16_4: null,
    isInAppBrowser: false,
    isChromium: true,
    isFirefoxAndroid: false,
    ...over,
  }
}

const IOS_MODERN = platformInfo({ isIOS: true, isChromium: false, iosVersion: '17.5', iosVersionAtLeast16_4: true })
const IOS_OLD = platformInfo({ isIOS: true, isChromium: false, iosVersion: '15.7', iosVersionAtLeast16_4: false })

let onClose: () => void
let onInstall: () => void

beforeEach(() => {
  onClose = vi.fn(() => {})
  onInstall = vi.fn(() => {})
})

function renderDialog(platform: PlatformInfo, props: { open?: boolean; promptAvailable?: boolean } = {}) {
  return render(
    <InstallDialog
      open={props.open ?? true}
      onClose={onClose}
      promptAvailable={props.promptAvailable ?? false}
      onInstall={onInstall}
      platform={platform}
    />
  )
}

describe('InstallDialog', () => {
  it('renders nothing when closed', () => {
    renderDialog(IOS_MODERN, { open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  describe('iOS', () => {
    it('shows the Share → Add to Home Screen steps', () => {
      renderDialog(IOS_MODERN)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.getByText(/Tap the Share button/i)).toBeInTheDocument()
      expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument()
      // The final step's "Add" is wrapped in curly quotes by the component.
      expect(screen.getByText(/\u201CAdd\u201D/)).toBeInTheDocument()
    })

    it('explains that iOS asks for permission after installing', () => {
      renderDialog(IOS_MODERN)
      expect(screen.getByText(/open Suparbox from its new home-screen icon/i)).toBeInTheDocument()
    })

    it('warns when the iOS version is below 16.4', () => {
      renderDialog(IOS_OLD)
      expect(screen.getByText(/iOS 16.4 or newer/)).toBeInTheDocument()
      // The normal post-install note is replaced by the warning.
      expect(screen.queryByText(/home-screen icon/i)).not.toBeInTheDocument()
    })

    it('prepends an "Open in Safari" step inside an in-app browser', () => {
      renderDialog(platformInfo({ ...IOS_MODERN, isInAppBrowser: true }))
      expect(screen.getByText(/Open in Safari/)).toBeInTheDocument()
      // Four steps: open in Safari + the three install steps.
      expect(document.querySelectorAll('ol li')).toHaveLength(4)
    })
  })

  describe('Chromium', () => {
    it('shows a working Install button when the prompt event fired', () => {
      renderDialog(platformInfo(), { promptAvailable: true })
      const button = screen.getByRole('button', { name: 'Install' })
      fireEvent.click(button)
      expect(onInstall).toHaveBeenCalledTimes(1)
    })

    it('falls back to menu instructions when no prompt is available', () => {
      renderDialog(platformInfo(), { promptAvailable: false })
      expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument()
      expect(screen.getByText(/Install app/)).toBeInTheDocument()
      // No meta commentary about the browser's prompt state — just the steps.
      expect(screen.queryByText(/automatic install/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/hasn’t offered/i)).not.toBeInTheDocument()
    })
  })

  it('shows menu instructions on Firefox Android', () => {
    renderDialog(platformInfo({ isChromium: false, isFirefoxAndroid: true }))
    expect(screen.getByText(/Add to Home screen/)).toBeInTheDocument()
    expect(screen.getByText(/alarms work in Firefox without installing/i)).toBeInTheDocument()
  })

  it('closes on Escape and on overlay click, but not on inner click', () => {
    renderDialog(IOS_MODERN)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    const dialog = screen.getByRole('dialog')
    fireEvent.click(dialog) // inner click — stopped from reaching the overlay
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(dialog.parentElement!) // the overlay
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('offers no permanent-dismiss option — the dialog can always be reopened', () => {
    renderDialog(IOS_MODERN)
    expect(screen.queryByText(/show this again/i)).not.toBeInTheDocument()
  })
})