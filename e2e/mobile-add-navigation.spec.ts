import { test, expect } from '@playwright/test'

for (const width of [320, 390, 430, 768, 1024, 1280, 1440]) test(`add navigation at ${width}px`, async ({ browser }) => {
    const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width, height: 850 } })
    await page.addInitScript(() => { localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1') })
    await page.goto('/discover')
    const top = page.locator('.public-home .market-add')
    if (width <= 760) {
        await expect(top).toBeHidden()
        const add = page.locator('.mobile-nav .mobile-nav-add')
        await expect(add).toBeVisible({ timeout: 60000 })
        await expect(add.locator('span')).toHaveCSS('background-color', 'rgb(8, 125, 54)')
        await add.click()
        const menu = page.getByRole('dialog', { name: 'Додати' })
        await expect(menu.getByRole('button', { name: '＋ Додати товар' })).toBeVisible()
        await expect(menu.getByRole('button', { name: '↗ Створити запит' })).toBeVisible()
        await add.click()
        await expect(menu).toBeHidden()
    } else await expect(top).toBeVisible()
    await page.close()
})
