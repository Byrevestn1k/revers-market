import { test, expect } from '@playwright/test'

for (const mode of ['denied', 'prompt', 'unavailable', 'timeout', 'granted'] as const) test(`geolocation permission ${mode}`, async ({ browser }) => {
  test.setTimeout(90000)
  const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width: 390, height: 850 }, isMobile: true, hasTouch: true })
  await page.addInitScript(mode => {
    localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1')
    sessionStorage.setItem('discoverMapState', JSON.stringify({ searchCity: null, nearbyPoint: { latitude: 50.62, longitude: 26.25 }, nearbyAddress: 'Попередня точка', center: { latitude: 50.62, longitude: 26.25 }, zoom: 10, radius: 2, nearbyRadius: 5, geoZone: '', region: '', geoSettlement: null, localCategoryId: '', deliveryMethod: '', showProducts: true, showBuyRequests: true, mapQuery: '', mapSearch: '', searchIn: 'all', searchScope: 'nearby', resultPage: 1 }))
    ;(window as any).qaPermission = mode === 'denied' ? 'denied' : mode === 'granted' ? 'granted' : 'prompt'
    ;(window as any).qaCalls = 0
    Object.defineProperty(navigator, 'permissions', { value: { query: async () => ({ state: (window as any).qaPermission }) }, configurable: true })
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (success: Function, fail: Function) => { (window as any).qaCalls++; if ((window as any).qaPermission === 'granted') success({ coords: { latitude: 50.63, longitude: 26.26 } }); else fail({ code: mode === 'unavailable' ? 2 : mode === 'timeout' ? 3 : 1 }) } }, configurable: true })
  }, mode)
  await page.route('https://revgeocode.search.hereapi.com/**', route => route.fulfill({ json: { items: [] } }))
  await page.goto('/discover')
  await page.getByRole('button', { name: 'Параметри', exact: true }).click()
  await page.getByRole('button', { name: 'Змінити', exact: true }).click()
  expect(await page.evaluate(() => (window as any).qaCalls)).toBe(0)
  await page.getByRole('button', { name: 'Моє місцезнаходження' }).click()
  if (mode === 'denied' || mode === 'prompt') {
    await expect(page.locator('.map-location-group')).toContainText(mode === 'denied' ? 'заблоковано' : 'не надано')
    if (mode === 'denied') expect(await page.evaluate(() => (window as any).qaCalls)).toBe(0)
    await page.getByRole('button', { name: 'Як увімкнути' }).click()
    await expect(page.locator('.map-geo-help')).toContainText('Дозволи')
    await expect(page.locator('.map-compact-address')).toContainText('Попередня точка')
    await page.evaluate(() => { (window as any).qaPermission = 'granted' })
    await page.getByRole('button', { name: 'Спробувати знову' }).click()
    await expect(page.locator('.map-compact-address')).toContainText('Моє поточне місце', { timeout: 25000 })
  } else if (mode === 'granted') await expect(page.locator('.map-compact-address')).toContainText('Моє поточне місце', { timeout: 25000 })
  else { await expect(page.locator('.map-location-group')).toContainText(mode === 'timeout' ? 'вчасно' : 'недоступне'); await expect(page.locator('.map-compact-address')).toContainText('Попередня точка') }
  await page.close()
})
