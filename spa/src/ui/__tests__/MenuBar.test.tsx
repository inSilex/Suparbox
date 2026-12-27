import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MenuBar } from '../MenuBar'
import type { ArboxUserProfile, ArboxMembership, ArboxClubLocation } from '../../api/arbox'

const profile: ArboxUserProfile = {
  id: 1,
  email: 'maya@example.com',
  first_name: 'Maya',
  last_name: 'Cohen',
  language: 'en',
  image: '',
  phone: null,
  gender: null,
  birthday: null,
  last_login: null,
}

const locations: ArboxClubLocation[] = [{ id: 10, name: 'Suparbox (Downtown)' }]

const memberships: ArboxMembership[] = [
  { id: 20, user_fk: 1, box_fk: 1, active: 1, membership_types: { id: 5, name: 'Unlimited' } },
]

const filterLocations: [number, string][] = [[30, 'Downtown']]

function renderBar() {
  return render(
    <MenuBar
      profile={profile}
      onLogout={vi.fn()}
      memberships={memberships}
      selectedMembershipId={20}
      onMembershipChange={vi.fn()}
      locations={locations}
      selectedLocationId={10}
      onLocationChange={vi.fn()}
      filterLocations={filterLocations}
      selectedFilterLocationId={30}
      onFilterLocationChange={vi.fn()}
      activeTab="schedule"
    />,
  )
}

const overlay = () => document.querySelector('[class*="dropdownOverlay"]')

describe('MenuBar', () => {
  it('orders collapsible elements: location, sub-location, membership, profile last', () => {
    renderBar()
    const labels = Array.from(document.querySelectorAll('[data-collapse-item] > button')).map(b =>
      b.getAttribute('aria-label'),
    )
    expect(labels).toEqual(['Suparbox (Downtown)', 'Downtown', 'Unlimited', 'Maya'])
  })

  it('profile button carries the name; clicking it opens a bubble with name and email', () => {
    renderBar()
    expect(screen.queryByText('maya@example.com')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Maya' }))
    // The bubble shows both the name and the email.
    expect(screen.getAllByText('Maya').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('maya@example.com')).toBeInTheDocument()
  })

  it('clicking the overlay closes the profile bubble', () => {
    renderBar()
    fireEvent.click(screen.getByRole('button', { name: 'Maya' }))
    expect(overlay()).toBeInTheDocument()
    fireEvent.click(overlay()!)
    expect(screen.queryByText('maya@example.com')).not.toBeInTheDocument()
    expect(overlay()).not.toBeInTheDocument()
  })

  it('opening a nav dropdown closes the profile bubble', () => {
    renderBar()
    // Capture the reference before the dropdown opens — once open, the
    // dropdown's "Suparbox (Downtown)" item matches the same name.
    const locationBtn = screen.getByRole('button', { name: 'Suparbox (Downtown)' })
    fireEvent.click(screen.getByRole('button', { name: 'Maya' }))
    fireEvent.click(locationBtn)
    expect(screen.queryByText('maya@example.com')).not.toBeInTheDocument()
    expect(locationBtn.closest('[class*="navItem"]')?.querySelector('[class*="navDropdown"]')).toBeInTheDocument()
  })
})