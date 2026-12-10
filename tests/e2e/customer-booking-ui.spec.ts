import { expect, test, type Page } from '@playwright/test'

const DEMO_PASS = process.env.DEMO_SEED_PASSWORD || 'MuzicoDemo2026!'

async function signInViaUi(page: Page, email: string) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' })
  await page.fill('input[name="email"]', email)
  await page.fill('input[name="password"]', DEMO_PASS)
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), {
    timeout: 20_000,
    waitUntil: 'domcontentloaded',
  })
}

test.describe('Customer Account-Linking — Browser UI Verification', () => {
  test('approved customer can submit and cancel a booking request via browser UI', async ({
    page,
  }) => {
    test.setTimeout(45_000)
    await signInViaUi(page, 'priya.sharma@demo-artists.in')
    await page.goto('/customer/bookings', { waitUntil: 'domcontentloaded' })

    const requestBtn = page.locator('button:has-text("Request Session")')
    await expect(requestBtn).toBeVisible()
    await requestBtn.click()

    await expect(page.locator('#cust-bk-date')).toBeVisible()
    await page.fill('#cust-bk-date', '2027-04-15')
    await page.fill('#cust-bk-time', '11:00')
    await page.fill('#cust-bk-notes', 'Playwright E2E UI booking test')
    await page.click('button:has-text("Submit Request")')

    await expect(page.locator('text=Playwright E2E UI booking test').first()).toBeVisible({
      timeout: 15_000,
    })

    // Cancel the test booking via UI so local demo DB stays clean
    const testCard = page.locator('div', { hasText: 'Playwright E2E UI booking test' }).first()
    const cancelBtn = testCard.locator('button:has-text("Cancel")').first()
    if (await cancelBtn.isVisible().catch(() => false)) {
      await cancelBtn.click()
    }
  })

  test('pending customer cannot submit bookings through browser UI', async ({ page }) => {
    await signInViaUi(page, 'rhea.kapoor@demo-artists.in')
    await page.goto('/customer/bookings', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('text=Account Pending Studio Approval')).toBeVisible()
    await expect(page.locator('button:has-text("Request Session")')).toHaveCount(0)
  })

  test('revoked customer cannot submit bookings through browser UI', async ({ page }) => {
    await signInViaUi(page, 'meera.nambiar@demo-artists.in')
    await page.goto('/customer/bookings', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('text=Your Artist Portal Access Was Revoked')).toBeVisible()
    await expect(page.locator('button:has-text("Request Session")')).toHaveCount(0)
  })

  test('staff owner sees Studio Console guidance and cannot submit customer bookings via UI', async ({
    page,
  }) => {
    await signInViaUi(page, 'owner@muzico.in')
    await page.goto('/customer/bookings', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('text=You are signed in as studio staff')).toBeVisible()
    await expect(page.locator('button:has-text("Request Session")')).toHaveCount(0)
  })
})
