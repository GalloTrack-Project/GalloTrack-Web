import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { formatDate } from '@/lib/i18n'
import ProfilePage from './page'

const state = vi.hoisted(() => ({
  user: { id: 'user-1', email: 'owner@example.com' } as {
    id: string
    email: string | null
  } | null,
  profile: null as Record<string, unknown> | null,
}))

const supabaseMocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
}))

vi.mock('@/lib/registry', () => ({
  supabase: {
    auth: { getUser: supabaseMocks.getUser },
    from: supabaseMocks.from,
  },
}))

function baseProfile(overrides: Record<string, unknown> = {}) {
  return {
    full_name: 'Juan dela Cruz',
    phone_number: '09171234567',
    farm_name: 'San Pedro Breeding Farm',
    avatar_url: '',
    is_admin: false,
    role: 'owner',
    updated_at: '2025-01-02T10:30:00.000Z',
    ...overrides,
  }
}

describe('Profile page layout', () => {
  beforeEach(() => {
    localStorage.clear()
    state.user = { id: 'user-1', email: 'owner@example.com' }
    state.profile = baseProfile()
    supabaseMocks.getUser.mockReset()
    supabaseMocks.from.mockReset()
    supabaseMocks.getUser.mockResolvedValue({
      data: { user: state.user },
      error: null,
    })
    supabaseMocks.from.mockImplementation((table: string) => {
      if (table !== 'profiles') throw new Error(`Unexpected table: ${table}`)
      return {
        select: () => ({
          eq: () => ({
            single: async () => ({ data: state.profile, error: null }),
          }),
        }),
      }
    })
  })

  it('uses the compact two-column layout with one photo trigger and a read-only email', async () => {
    render(<ProfilePage />)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Profile Management' }),
    ).toBeInTheDocument()
    expect(await screen.findByDisplayValue('Juan dela Cruz')).toBeInTheDocument()

    const layout = screen.getByTestId('profile-layout')
    expect(layout).toHaveClass('grid-cols-1')
    expect(layout).toHaveClass('lg:grid-cols-[340px_minmax(0,1fr)]')

    expect(screen.getAllByRole('button', { name: 'Change photo' })).toHaveLength(1)
    expect(screen.getByText('Farm Owner')).toBeInTheDocument()
    expect(screen.getByText('San Pedro Breeding Farm')).toBeInTheDocument()
    expect(screen.getByText('09171234567')).toBeInTheDocument()

    const avatar = screen.getByTestId('profile-avatar')
    expect(avatar).toHaveTextContent('JC')
    expect(avatar.querySelector('img')).toBeNull()

    const email = screen.getByLabelText('Email address')
    expect(email).toHaveValue('owner@example.com')
    expect(email).toHaveAttribute('readonly')
    expect(email).toHaveAttribute('aria-describedby', 'profile-email-helper')
    expect(
      screen.getByText("This is your sign-in email and can't be changed here"),
    ).toBeInTheDocument()
  })

  it('formats the last-updated date with the active locale', async () => {
    const updatedAt = '2025-01-02T10:30:00.000Z'
    state.profile = baseProfile({ is_admin: true, role: 'admin', updated_at: updatedAt })
    render(<ProfilePage />)

    expect(await screen.findByDisplayValue('Juan dela Cruz')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()

    const expected = formatDate(updatedAt, 'en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
    expect(screen.getByTestId('profile-last-updated')).toHaveTextContent(expected)
  })

  it('hides last updated and optional farm/phone details when values are empty', async () => {
    state.profile = baseProfile({
      phone_number: '',
      farm_name: '',
      updated_at: null,
    })
    render(<ProfilePage />)

    expect(await screen.findByDisplayValue('Juan dela Cruz')).toBeInTheDocument()
    expect(screen.queryByText('Last updated')).not.toBeInTheDocument()
    expect(screen.queryByText('Farm')).not.toBeInTheDocument()
    expect(screen.queryByText('Phone')).not.toBeInTheDocument()
  })
})
