import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginPage } from '../LoginPage'
import { ErrorProvider } from '../AppErrorDisplay'
import { apiError } from '../../test/fakeClient'

function renderLogin(overrides: Partial<Parameters<typeof LoginPage>[0]> = {}) {
  const props = {
    onLogin: vi.fn(async () => undefined),
    onMfaRequest: vi.fn(async () => 42),
    onMfaLogin: vi.fn(async () => undefined),
    ...overrides,
  }
  // ErrorProvider mounts the toast viewport — transient errors surface there now.
  render(
    <ErrorProvider>
      <LoginPage {...props} />
    </ErrorProvider>
  )
  return props
}

async function enterEmail(email = 'demo@suparbox.mock') {
  await userEvent.type(screen.getByPlaceholderText('your@email.com'), email)
}

beforeEach(() => {
  localStorage.clear()
})

describe('LoginPage — MFA mode (default)', () => {
  it('submit is disabled until an email is entered', () => {
    renderLogin()
    expect(screen.getByRole('button', { name: 'Send code' })).toBeDisabled()
  })

  it('requests a code, then logs in with the 4-digit code', async () => {
    const props = renderLogin()
    await enterEmail()
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }))

    // code input appears, email field disappears
    const codeInput = await screen.findByPlaceholderText('4-digit code')
    expect(props.onMfaRequest).toHaveBeenCalledWith({ type: 'email', value: 'demo@suparbox.mock' })

    await userEvent.type(codeInput, '1234')
    await userEvent.click(screen.getByRole('button', { name: 'Login' }))

    await waitFor(() => {
      expect(props.onMfaLogin).toHaveBeenCalledWith({
        type: 'email',
        value: 'demo@suparbox.mock',
        code: '1234',
        id: 42,
      })
    })
    expect(screen.queryByText('Incorrect MFA code.')).not.toBeInTheDocument()
  })

  it('shows "Incorrect MFA code." when the server rejects the code (400)', async () => {
    const props = renderLogin({
      onMfaLogin: vi.fn(async () => {
        throw apiError(400, 'Incorrect MFA code.')
      }),
    })
    await enterEmail()
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }))
    await userEvent.type(await screen.findByPlaceholderText('4-digit code'), '9999')
    await userEvent.click(screen.getByRole('button', { name: 'Login' }))

    expect(await screen.findByText('Incorrect MFA code.')).toBeInTheDocument()
    expect(props.onMfaLogin).toHaveBeenCalledOnce()
  })

  it('shows a friendly error when the code request fails', async () => {
    renderLogin({
      onMfaRequest: vi.fn(async () => {
        throw apiError(500, 'boom')
      }),
    })
    await enterEmail()
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }))
    expect(await screen.findByText('Request failed, please check your email.')).toBeInTheDocument()
  })
})

describe('LoginPage — password mode', () => {
  it('switches to password mode and logs in', async () => {
    const props = renderLogin()
    await userEvent.click(screen.getByRole('button', { name: 'Login with password' }))
    await enterEmail()
    const pwInput = document.querySelector('input[type="password"]') as HTMLInputElement
    await userEvent.type(pwInput, 'hunter2')
    expect(pwInput.value).toBe('hunter2')

    await userEvent.click(screen.getByRole('button', { name: 'Login' }))
    await waitFor(() => {
      expect(props.onLogin).toHaveBeenCalledWith({ email: 'demo@suparbox.mock', password: 'hunter2' })
    })
  })

  it('shows "Incorrect login details." on 512', async () => {
    renderLogin({
      onLogin: vi.fn(async () => {
        throw { status: 512, url: 'x', bodyText: 'Incorrect Login Details' }
      }),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Login with password' }))
    await enterEmail()
    const pwInput = document.querySelector('input[type="password"]') as HTMLInputElement
    await userEvent.type(pwInput, 'wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Login' }))
    expect(await screen.findByText('Incorrect login details.')).toBeInTheDocument()
  })

  it('locks out with a countdown on 429 and disables inputs', async () => {
    renderLogin({
      onLogin: vi.fn(async () => {
        throw apiError(429, 'rate limited')
      }),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Login with password' }))
    await enterEmail()
    await userEvent.type(document.querySelector('input[type="password"]') as HTMLInputElement, 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Login' }))

    expect(await screen.findByText(/Please try again in/)).toBeInTheDocument()
    // email input is disabled during lockout
    const emailInput = document.querySelector('input[autocomplete="email"]') as HTMLInputElement
    expect(emailInput.disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Login' })).toBeDisabled()
  })
})