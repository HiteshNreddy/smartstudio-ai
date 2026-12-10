import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
] as const

const SCREENSHOT_DIR = process.env.PLAYWRIGHT_SCREENSHOT_DIR || ''

test.describe('Phase 4 — Responsive Layout & Visual Integrity', () => {
  for (const vp of VIEWPORTS) {
    test(`zero horizontal overflow across auth routes at ${vp.name}`, async ({ page, browserName }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })

      for (const route of ['/login', '/register', '/forgot-password', '/reset-password']) {
        await page.goto(route, { waitUntil: 'domcontentloaded' })
        await expect(page.locator('html')).toHaveClass(/dark/)
        await expect(page.locator('h1').first()).toBeVisible()

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        )
        expect(overflow, `Horizontal overflow detected on ${route} at ${vp.name}`).toBe(false)

        if (
          SCREENSHOT_DIR &&
          browserName === 'chromium' &&
          (route === '/login' || route === '/register' || route === '/forgot-password')
        ) {
          const outDir = path.resolve(SCREENSHOT_DIR)
          fs.mkdirSync(outDir, { recursive: true })
          const slug = route.replace(/\//g, '') || 'home'
          await page.screenshot({
            path: path.join(outDir, `${slug}-${vp.name}.png`),
            fullPage: true,
          })
        }
      }
    })
  }

  test('app shell navigation adapts cleanly when accessible or redirects safely at mobile & desktop', async ({
    page,
    browserName,
  }) => {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')
      await expect(page.locator('h1').first()).toBeVisible()

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(overflow, `Horizontal overflow on / at ${vp.name}`).toBe(false)

      if (SCREENSHOT_DIR && browserName === 'chromium' && (vp.width === 1440 || vp.width === 390)) {
        const outDir = path.resolve(SCREENSHOT_DIR)
        fs.mkdirSync(outDir, { recursive: true })
        await page.screenshot({
          path: path.join(outDir, `entry-${vp.name}.png`),
          fullPage: true,
        })
      }
    }
  })
})
