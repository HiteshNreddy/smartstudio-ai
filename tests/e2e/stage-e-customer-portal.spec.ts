import { expect, test } from '@playwright/test'

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 640 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'laptop-1280', width: 1280, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
]

const CUSTOMER_ROUTES = [
  '/customer',
  '/customer/bookings',
  '/customer/projects',
  '/customer/music',
  '/customer/billing',
  '/customer/notifications',
  '/customer/account',
]

test.describe('Stage E — Customer Portal Route Guards & Multi-Viewport Integrity', () => {
  for (const vp of VIEWPORTS) {
    test(`customer routes redirect safely with zero overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      for (const route of CUSTOMER_ROUTES) {
        await page.goto(route, { waitUntil: 'domcontentloaded' })
        expect(page.url()).toContain('/login')
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        )
        expect(overflow, `Overflow on ${route} at ${vp.name}`).toBe(false)
      }
    })
  }
})
