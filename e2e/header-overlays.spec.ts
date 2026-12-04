import { test, expect } from '@playwright/test'

for (const width of [320, 390, 768, 1024, 1280, 1440]) test(`header overlays remain usable at ${width}px`, async ({ browser }) => {
    const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width, height: 850 } })
    await page.addInitScript(() => { localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1') })
    await page.goto('/discover')
    await page.getByRole('button', { name: 'Центр допомоги' }).first().click()
    const panel = page.locator('.help-panel')
    await expect(panel).toBeVisible()
    const search = panel.getByRole('searchbox')
    await search.fill('доставка')
    await expect(search).toHaveValue('доставка')
    await panel.getByRole('button', { name: 'Закрити допомогу' }).click()
    const menu = page.locator('.pwa-guest-menu')
    await menu.locator('summary').click()
    const install = menu.getByRole('button', { name: /Встановити застосунок/ })
    await expect(install).toBeVisible()
    const menuBox = (await menu.locator('div').boundingBox())!
    expect(menuBox.x).toBeGreaterThanOrEqual(0)
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width)
    await install.click()
    await expect(page.locator('.pwa-invitation')).toBeVisible()
    await page.close()
})

test('installed PWA displays installation status', async ({ browser }) => {
    const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width: 390, height: 850 } })
    await page.addInitScript(() => {
        localStorage.setItem('deshchotreba-onboarding-v1', 'done')
        const original = window.matchMedia.bind(window)
        window.matchMedia = query => query === '(display-mode: standalone)' ? { ...original(query), matches: true, addEventListener() {}, removeEventListener() {} } : original(query)
    })
    await page.goto('/discover')
    await page.locator('.pwa-guest-menu summary').click()
    await expect(page.locator('.pwa-installed-label')).toHaveText('Застосунок уже встановлено')
    const box = (await page.locator('.pwa-guest-menu div').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    await page.close()
})
