import { test, expect } from '@playwright/test'

test.describe('Phase 3 — Premium Authentication Experience', () => {
  test('login split-screen separates sign-up fields and supports password visibility + validation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/login')

    // Split visual showcase rendered on desktop without sign-up clutter in the form
    await expect(page.getByText('Studio A · Console Bus')).toBeVisible()
    const logoLoaded = await page
      .getByAltText('Muzico Studios logo')
      .first()
      .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)
    expect(logoLoaded).toBe(true)
    await expect(page.getByText('Full Name (for Sign Up)')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Sign Up' })).toHaveCount(0)

    // Password visibility toggle
    const passwordInput = page.locator('#password')
    await expect(passwordInput).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(passwordInput).toHaveAttribute('type', 'text')
    await page.getByRole('button', { name: 'Hide password' }).click()
    await expect(passwordInput).toHaveAttribute('type', 'password')

    // Client-side validation alert on empty submission
    await page.getByRole('button', { name: 'Sign In' }).click()
    const errorBanner = page.getByTestId('auth-alert-error')
    await expect(errorBanner).toHaveAttribute('role', 'alert')
    await expect(errorBanner).toContainText('Please enter a valid studio email address.')

    // Valid email with missing password shows password validation
    await page.getByLabel('Email Address').fill('engineer@muzico.in')
    await page.getByRole('button', { name: 'Sign In' }).click()
    await expect(errorBanner).toContainText('Please enter your password to sign in.')
  })

  test('login displays server error and info feedback banners cleanly', async ({ page }) => {
    await page.goto('/login?error=Invalid+login+credentials')
    const errorBanner = page.getByTestId('auth-alert-error')
    await expect(errorBanner).toHaveAttribute('role', 'alert')
    await expect(errorBanner).toContainText('Invalid login credentials')

    await page.goto('/login?message=Your+password+has+been+updated')
    const infoBanner = page.getByTestId('auth-alert-info')
    await expect(infoBanner).toHaveAttribute('role', 'status')
    await expect(infoBanner).toContainText('Your password has been updated')
  })

  test('registration renders split layout, password toggle, validation, and server error feedback', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/register')

    await expect(page.getByRole('heading', { name: 'Artist Client Registration' })).toBeVisible()
    await expect(page.getByText('Studio Approval Workflow')).toBeVisible()

    // Password visibility toggle on registration
    const passwordInput = page.locator('#password')
    await expect(passwordInput).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(passwordInput).toHaveAttribute('type', 'text')

    // Validation checks
    await page.getByRole('button', { name: /complete artist registration/i }).click()
    const errorBanner = page.getByTestId('auth-alert-error')
    await expect(errorBanner).toHaveAttribute('role', 'alert')
    await expect(errorBanner).toContainText('Full legal name is required')

    await page.getByLabel(/full legal name/i).fill('Aarav Sharma')
    await page.getByLabel(/email address/i).fill('aarav@example.com')
    await passwordInput.fill('123')
    await page.getByRole('button', { name: /complete artist registration/i }).click()
    await expect(errorBanner).toContainText('Password must be at least 6 characters')

    // Server query param error feedback
    await page.goto('/register?error=Email+already+registered')
    await expect(page.getByTestId('auth-alert-error')).toContainText('Email already registered')
  })

  test('forgot-password validates email and renders query feedback states', async ({ page }) => {
    await page.goto('/forgot-password')

    await page.getByRole('button', { name: /send reset link/i }).click()
    await expect(page.getByTestId('auth-alert-error')).toContainText(
      'Please enter a valid email address.'
    )

    await page.goto(
      '/forgot-password?message=If+an+account+exists+with+that+email,+password+reset+instructions+have+been+sent.'
    )
    await expect(page.getByTestId('auth-alert-info')).toContainText(
      'password reset instructions have been sent'
    )

    await page.goto('/forgot-password?error=Too+many+requests')
    await expect(page.getByTestId('auth-alert-error')).toContainText('Too many requests')
  })

  test('reset-password renders expired/invalid recovery state cleanly without hosted credentials', async ({
    page,
  }) => {
    await page.goto('/reset-password')

    await expect(page.getByRole('heading', { name: 'Reset Link Expired or Invalid' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Request New Reset Link' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Return to Sign In' })).toBeVisible()

    await page.goto('/reset-password?error=Recovery+session+expired')
    await expect(page.getByTestId('auth-alert-error')).toContainText('Recovery session expired')
  })

  test('all auth and recovery pages remain responsive without overflow on mobile and desktop', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport)
      for (const route of ['/login', '/register', '/forgot-password', '/reset-password']) {
        await page.goto(route)
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        )
        expect(hasOverflow).toBe(false)
      }
    }
  })
})
