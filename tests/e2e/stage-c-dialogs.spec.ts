import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

test.describe('Stage C — Dialog Scroll & Responsive Viewport Safety', () => {
  test('DialogContent primitive includes viewport-bounded internal scrolling', () => {
    const dialogSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/dialog.tsx'),
      'utf8'
    )
    expect(dialogSrc).toContain('max-h-[calc(100dvh-2rem)]')
    expect(dialogSrc).toContain('overflow-y-auto')
    expect(dialogSrc).toContain('items-start sm:items-center')
  })

  test('auth & protected route redirects fit 360px mobile and 1280x768 laptop without horizontal overflow', async ({
    page,
  }) => {
    for (const vp of [
      { width: 360, height: 640 },
      { width: 1280, height: 768 },
    ]) {
      await page.setViewportSize(vp)
      for (const route of ['/login', '/bookings', '/invoices', '/customer']) {
        await page.goto(route, { waitUntil: 'domcontentloaded' })
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        )
        expect(overflow, `Overflow detected on ${route} at ${vp.width}x${vp.height}`).toBe(false)
      }
    }
  })
})
