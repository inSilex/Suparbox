import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LessonAttendeesDialog } from '../LessonAttendeesDialog'
import * as fx from '../../test/fixtures'

describe('LessonAttendeesDialog', () => {
  it('renders nothing when there is no lesson', () => {
    const { container } = render(<LessonAttendeesDialog lesson={null} onClose={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })

  it('lists the registered people with names and avatar initials', () => {
    const lesson = fx.booked({
      booked_users: [
        { id: 1, first_name: 'Ada', last_name: 'Lovelace', is_user: true },
        { id: 2, first_name: 'Grace', last_name: 'Hopper', is_user: true, image: 'https://example.com/g.png' },
      ],
    })
    const { container } = render(<LessonAttendeesDialog lesson={lesson} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()
    // no image -> initials fallback; with image -> the img itself
    expect(screen.getByText('AL')).toBeInTheDocument()
    expect(container.querySelector('img[src="https://example.com/g.png"]')).not.toBeNull()
  })

  it('shows an empty message when nobody is registered', () => {
    render(<LessonAttendeesDialog lesson={fx.booked({ booked_users: [] })} onClose={vi.fn()} />)
    expect(screen.getByText('No one is registered yet.')).toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    const onClose = vi.fn()
    render(<LessonAttendeesDialog lesson={fx.booked()} onClose={onClose} />)
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})