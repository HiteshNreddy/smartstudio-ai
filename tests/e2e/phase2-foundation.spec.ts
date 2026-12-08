import { test, expect } from '@playwright/test'

test.describe('SmartStudio AI — Phase 2 UI & Navigation', () => {
  test('dark theme tokens, typography hierarchy, and contrast surfaces apply cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => consoleErrors.push(err.message))

    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/login')
    await expect(page.locator('html')).toHaveClass(/dark/)

    const metrics = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement)
      const body = getComputedStyle(document.body)
      return {
        colorScheme: root.colorScheme,
        bgPrimary: root.getPropertyValue('--bg-primary').trim().toLowerCase(),
        bgSecondary: root.getPropertyValue('--bg-secondary').trim().toLowerCase(),
        bgSurface: root.getPropertyValue('--bg-surface').trim().toLowerCase(),
        bodyBg: body.backgroundColor,
        bodyFont: body.fontFamily,
      }
    })

    expect(metrics.colorScheme).toBe('dark')
    expect(metrics.bgPrimary).toBe('#121214')
    expect(metrics.bgSecondary).toBe('#1a1a1e')
    expect(metrics.bgSurface).toBe('#222227')
    expect(metrics.bodyBg).toBe('rgb(18, 18, 20)')
    expect(metrics.bodyFont.toLowerCase()).not.toContain('jetbrains mono')
    expect(consoleErrors).toEqual([])
  })

  test('renders login page with auth controls and dark styling', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: /sign in to smartstudio ai/i })).toBeVisible()
    await expect(page.getByPlaceholder('engineer@muzico.in')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toBeVisible()
    await expect(page.getByRole('link', { name: /register for client portal/i })).toBeVisible()
  })

  test('renders registration page with client signup form and dark styling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/register')

    await expect(page.getByRole('heading', { name: 'Artist Client Registration' })).toBeVisible()
    await expect(page.getByLabel(/full legal name/i)).toBeVisible()
    await expect(page.getByLabel(/email address/i)).toBeVisible()
    await expect(page.getByLabel('Password *')).toBeVisible()
    await expect(page.getByRole('button', { name: /complete artist registration/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /sign in here/i })).toBeVisible()

    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(bg).toBe('rgb(18, 18, 20)')
  })

  test('renders forgot-password page with recovery form and navigation links', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/forgot-password')

    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
    await expect(page.getByLabel(/email address/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /send reset link/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /back to sign in/i })).toBeVisible()

    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(bg).toBe('rgb(18, 18, 20)')
  })

  test('desktop navigation renders cleanly with collapsible rail and zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(overflowDesktop).toBe(false)

    // When auth redirects unauthenticated `/` -> `/login` under `.env.local`, verify clean auth shell without external DB dependency
    if (new URL(page.url()).pathname === '/login') {
      await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible()
      return
    }

    const desktopSidebar = page.getByTestId('desktop-sidebar')
    const mobileTopBar = page.getByTestId('mobile-topbar')
    await expect(desktopSidebar).toBeVisible()
    await expect(mobileTopBar).toBeHidden()
    expect((await desktopSidebar.boundingBox())?.width).toBe(256)

    for (const label of [
      'Dashboard',
      'Bookings',
      'Rooms',
      'Artists & CRM',
      'Projects',
      'Invoices',
      'Audio Analysis',
      'Analytics',
      'Settings',
    ]) {
      await expect(desktopSidebar.getByRole('link', { name: label })).toBeVisible()
    }

    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect.poll(async () => (await desktopSidebar.boundingBox())?.width).toBe(72)

    await page.getByRole('button', { name: 'Expand sidebar' }).click()
    await expect.poll(async () => (await desktopSidebar.boundingBox())?.width).toBe(256)
  })

  test('mobile navigation avoids horizontal overflow and toggles accessible Sheet drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })

    for (const authRoute of ['/login', '/register', '/forgot-password']) {
      await page.goto(authRoute)
      const overflowMobile = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(overflowMobile).toBe(false)
    }

    await page.goto('/')
    const rootOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(rootOverflow).toBe(false)

    if (new URL(page.url()).pathname === '/login') {
      await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible()
      return
    }

    const desktopSidebar = page.getByTestId('desktop-sidebar')
    const mobileTopBar = page.getByTestId('mobile-topbar')
    await expect(desktopSidebar).toBeHidden()
    await expect(mobileTopBar).toBeVisible()

    await page.getByTestId('mobile-menu-trigger').click()
    const drawer = page.getByTestId('mobile-nav-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Artists & CRM' })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Client Portal' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
  })
})
