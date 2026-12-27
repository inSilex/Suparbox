import { describe, it, expect, vi } from 'vitest'
import { type ComponentProps } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MenuBar } from '../MenuBar'
import type { ArboxUserProfile, ArboxMembership, ArboxClubLocation } from '../../api/arbox'
import type { MembershipUsageItem } from '../../lib/membershipUsage'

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

const feedMemberships: MembershipUsageItem[] = [
  { id: 20, leftUnit: 5, totalSessions: 9, displayedEndDate: '2026-12-31' },
]

function renderBar(overrides: Partial<ComponentProps<typeof MenuBar>> = {}) {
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
      {...overrides}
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

  it('bubble shows the monthly quota using the server wording', () => {
    renderBar({
      feedMemberships,
      membershipCopy: {
        bookingsLeft: '{{leftUnit}} bookings remaining out of {{totalSessions}}',
        bookingsLeftOnly: 'valid until {{endDate}}',
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Maya' }))
    expect(screen.getByText('5 bookings remaining out of 9')).toBeInTheDocument()
    expect(screen.getByText('Valid until Dec 31, 2026')).toBeInTheDocument()
  })

  it('bubble falls back to built-in copy when server wording is unavailable', () => {
    renderBar({ feedMemberships })
    fireEvent.click(screen.getByRole('button', { name: 'Maya' }))
    expect(screen.getByText('5 of 9 lessons left this month')).toBeInTheDocument()
    expect(screen.getByText('Valid until Dec 31, 2026')).toBeInTheDocument()
  })

  it('bubble hides the quota block without usage data', () => {
    renderBar()
    fireEvent.click(screen.getByRole('button', { name: 'Maya' }))
    expect(screen.queryByText(/remaining out of|lessons left/)).not.toBeInTheDocument()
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