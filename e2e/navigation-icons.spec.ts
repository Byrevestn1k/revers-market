import { test, expect } from '@playwright/test'

for (const width of [320, 390, 768, 1024, 1280, 1440]) test(`clear account and navigation icons at ${width}px`, async ({ browser }) => {
  test.setTimeout(90000)
  const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width, height: 850 } })
  await page.addInitScript(() => { localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1') })
  await page.goto('/discover')
  await expect(page.locator('.market-account .ui-icon')).toBeVisible({ timeout: 60000 })
  if (width <= 760) {
    const nav = page.getByRole('navigation', { name: 'Основна навігація' })
    for (const name of ['Обране', 'Чати', 'Кабінет']) {
      const button = nav.getByRole('button', { name, exact: true })
      await expect(button.locator('svg.ui-icon')).toBeVisible()
      const box = (await button.boundingBox())!, icon = (await button.locator('svg.ui-icon').boundingBox())!
      expect(icon.width).toBe(24); expect(icon.height).toBe(24)
      expect(icon.x).toBeGreaterThanOrEqual(box.x); expect(icon.x + icon.width).toBeLessThanOrEqual(box.x + box.width)
    }
    await nav.getByRole('button', { name: 'Чати', exact: true }).click()
    await expect(page).toHaveURL(/\/auth\/login/)
    if (width === 390) {
      await page.goto('/discover')
      await nav.getByRole('button', { name: 'Кабінет', exact: true }).click()
      await expect(page).toHaveURL(/\/auth\/login/)
      await page.goto('/discover')
      await page.locator('.market-account').click()
      await expect(page).toHaveURL(/\/auth\/login/)
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  await page.close()
})
