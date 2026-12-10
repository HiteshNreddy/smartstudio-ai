import { test, expect } from '@playwright/test'

const PROTECTED_ROUTES = [
  '/',
  '/bookings',
  '/rooms',
  '/artists',
  '/projects',
  '/invoices',
  '/audio-analysis',
  '/analytics',
  '/settings',
  '/onboarding',
  '/customer',
] as const

test.describe('Stage A — Route Protection & API Auth Guards', () => {
  test('unauthenticated requests to all protected routes redirect to /login', async ({ page }) => {
    for (const route of PROTECTED_ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' })
      await expect(page).toHaveURL(/\/login/)
      await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible()
    }
  })

  test('unauthenticated API requests return 401 JSON without redirecting', async ({ request }) => {
    const endpoints = [
      '/api/crm/recommendations',
      '/api/crm/artists/00000000-0000-0000-0000-000000000000/insights',
      '/api/crm/artists/00000000-0000-0000-0000-000000000000/follow-up',
    ]

    for (const url of endpoints) {
      const res = await request.post(url)
      expect(res.status(), `${url} must reject unauthenticated requests with 401`).toBe(401)
      const json = await res.json()
      expect(json.error).toMatch(/unauthorized/i)
    }
  })
})
