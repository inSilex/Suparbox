import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { GymbystWorkout } from '@shared/gymbyst'
import { GymbystWorkoutBox } from '../GymbystWorkoutBox'

const WORKOUT: GymbystWorkout = {
  workout_date: '2026-12-27',
  group_name: 'WOD',
  group_color: '#EF4444',
  group_description: 'Functional training for all levels',
  membership_types: [
    { id: 'mt-downtown', name: 'Downtown' },
    { id: 'mt-haifa', name: 'Haifa' },
  ],
  name: 'Friday Grind',
  description: 'EMOM 20:\n10 wall balls\n10 push-press',
}

describe('GymbystWorkoutBox', () => {
  it('is expanded by default and shows the workout payload', () => {
    render(<GymbystWorkoutBox workout={WORKOUT} />)

    const button = screen.getByRole('button', { name: /WOD/ })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Friday Grind')).toBeInTheDocument()
    expect(screen.getByText(/EMOM 20/)).toBeInTheDocument()
    expect(screen.getByText('Functional training for all levels')).toBeInTheDocument()
    // The associated memberships are a filter concern, not box content.
    expect(screen.queryByText('Downtown')).not.toBeInTheDocument()
    expect(screen.queryByText('Haifa')).not.toBeInTheDocument()
  })

  it('collapses and expands again on click', async () => {
    render(<GymbystWorkoutBox workout={WORKOUT} />)
    const button = screen.getByRole('button', { name: /WOD/ })

    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Friday Grind')).not.toBeInTheDocument()

    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Friday Grind')).toBeInTheDocument()
  })

  it('omits empty fields', () => {
    render(<GymbystWorkoutBox workout={{ ...WORKOUT, name: '', description: '', group_description: '', membership_types: [] }} />)
    expect(screen.getByRole('button', { name: /WOD/ })).toBeInTheDocument()
    expect(screen.queryByText('Friday Grind')).not.toBeInTheDocument()
    expect(screen.queryByText(/EMOM/)).not.toBeInTheDocument()
  })
})
