import { test, expect } from '@playwright/test'

for (const width of [320, 390, 768, 1024, 1280, 1440]) test(`install icon and map loading at ${width}px`, async ({ browser }) => {
  test.setTimeout(90000)
  const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width, height: 850 }, reducedMotion: 'reduce' })
  await page.addInitScript(() => { localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1') })
  await page.route('**/api/map/markers?**', async route => { await new Promise(resolve => setTimeout(resolve, 1800)); await route.fulfill({ json: { markers: [], groups: [] } }) })
  await page.goto('/discover')
  await expect(page.locator('.market-language')).toHaveCount(0)
  const install = page.getByLabel('Меню встановлення')
  await expect(install.locator('svg')).toBeVisible({ timeout: 60000 })
  const box = (await install.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width)
  await install.click()
  await expect(page.getByRole('button', { name: /Встановити застосунок/ })).toBeVisible()
  await install.click()
  const loading = page.locator('.map-status .loading-map')
  await expect(loading).toBeVisible({ timeout: 60000 })
  await expect(loading.locator('svg')).toBeVisible()
  await expect(loading.locator('.loading-map-pin')).toHaveCount(3)
  await expect(loading.locator('.loading-map-pin path')).toHaveCount(3)
  const canvasBox = (await page.locator('.map-canvas-wrapper').boundingBox())!
  const loadingBox = (await loading.boundingBox())!
  expect(Math.abs(loadingBox.x + loadingBox.width / 2 - canvasBox.x - canvasBox.width / 2)).toBeLessThan(3)
  expect(Math.abs(loadingBox.y + loadingBox.height / 2 - canvasBox.y - canvasBox.height / 2)).toBeLessThan(3)
  await expect(loading.locator('.loading-map-outline')).toHaveCSS('animation-name', 'none')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  await page.close()
})
