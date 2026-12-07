import { test, expect } from '@playwright/test'

for (const kind of ['exact', 'neighbor', 'interpolated'] as const) test(`house suffix validates ${kind}`, async ({ browser }) => {
  test.setTimeout(90000)
  const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL, viewport: { width: 390, height: 850 } })
  await page.addInitScript(() => { localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1') })
  const settlement = { code: 'qa-rivne', name: 'Рівне', type: 'city', district: 'Рівненський район', region: 'Рівненська область', community: 'Рівненська' }
  const address = { label: "В'ячеслава Чорновола вулиця, 91Б, Рівне, Україна", city: 'Рівне', county: 'Рівненська область', state: 'Рівненська область', countryCode: 'UKR', street: "В'ячеслава Чорновола", houseNumber: '91Б' }
  await page.route('**/api/settlements?**', route => route.fulfill({ json: { settlements: [settlement], regions: ['Рівненська область'], total: 1 } }))
  await page.route('https://autocomplete.search.hereapi.com/**', route => route.fulfill({ json: { items: [{ id: 'qa-house', title: address.label, resultType: 'houseNumber', houseNumberType: 'PA', address }] } }))
  await page.route('https://geocode.search.hereapi.com/**', route => {
    const house = new URL(route.request().url()).searchParams.get('q')?.includes('Чорновола')
    return route.fulfill({ json: { items: [{ id: 'qa', title: 'Рівне', resultType: house ? 'houseNumber' : 'locality', houseNumberType: house ? (kind === 'interpolated' ? 'interpolated' : 'PA') : undefined, address: { ...address, houseNumber: kind === 'neighbor' && house ? '91В' : '91Б' }, position: { lat: 50.6199, lng: 26.2516 }, scoring: { fieldScore: { houseNumber: 1 } } }] } })
  })
  await page.goto('/discover')
  await page.getByRole('button', { name: 'Параметри', exact: true }).click()
  await page.getByRole('button', { name: 'Знайти поруч', exact: true }).click()
  await page.getByRole('button', { name: 'Змінити', exact: true }).click()
  await page.getByRole('button', { name: 'Вибрати адресу вручну' }).click()
  const dialog = page.getByRole('dialog', { name: 'Вибір адреси' })
  await dialog.getByRole('combobox').fill('Рівне')
  await dialog.getByRole('option', { name: /Рівне/ }).first().click()
  await dialog.getByPlaceholder('Назва вулиці').fill("В'ячеслава Чорновола")
  await dialog.getByPlaceholder('12').fill('91Б')
  await expect(dialog.getByText(address.label)).toBeVisible({ timeout: 20000 })
  await dialog.getByText(address.label).click()
  await dialog.getByRole('button', { name: 'Застосувати', exact: true }).click()
  if (kind === 'exact') {
    await expect(page.locator('.map-compact-address')).toContainText('91Б', { timeout: 20000 })
  } else {
    await expect(dialog).toContainText('Точну адресу не підтверджено', { timeout: 20000 })
    await expect(dialog.getByRole('button', { name: 'Зберегти адресу без координат' })).toBeVisible()
    await expect(page.locator('.map-compact-address')).toContainText('Точку пошуку не вибрано')
  }
  await page.close()
})
