import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires guarded isolated QA environment')

test('listing delivery choices keep one map at mobile and desktop widths', async ({ browser }) => {
  test.setTimeout(300000)
  const text = readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g, '\n')
  const block = text.split('## Hybrid\n')[1].split('\n## ')[0]
  const username = block.match(/Username: (.+)/)![1].trim(), password = block.match(/Password: (.+)/)![1].trim()
  const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL })
  await verifyQaIsolation(context.request)
  const login = await context.request.post('/api/auth/login', { data: { username, password } })
  if (login.status() !== 200) {
    const registration = await context.request.post('/api/auth/register', { data: { username, password, passwordConfirmation: password, email: 'single-point-qa@example.invalid', countryCode: 'UA', phone: '+380501234567' } })
    expect(registration.status()).toBe(201)
  }
  const page = await context.newPage()
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    for (const route of ['/my/products/new', '/my/requests/new']) {
      await page.goto(route)
      const skip = page.getByRole('button', { name: 'Пропустити вступ' })
      if (await skip.isVisible()) await skip.click()
      const section = page.locator('[data-guide="listing-location"]')
      await expect(section.locator('.profile-point-picker')).toHaveCount(1, { timeout: 60000 })
      const label = section.locator('strong')
      await expect(label).toBeVisible()
      const bounds = (await label.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1)
      if (await skip.isVisible()) await skip.click()
      for (const name of ['Самовивіз', 'Доставка продавцем', 'Поштова доставка']) {
        const checkbox = page.getByRole('checkbox', { name, exact: true })
        await checkbox.check()
        await expect(page.locator('.profile-point-picker')).toHaveCount(1)
        await checkbox.uncheck()
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    }
  }
  await context.close()
})
