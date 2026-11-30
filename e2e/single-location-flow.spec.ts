import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires guarded QA environment')
test('product and request retain their public point and old delivery requires confirmation', async ({ browser }) => {
  test.setTimeout(240000)
  const account = readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g, '\n').split('## Hybrid\n')[1].split('\n## ')[0]
  const username = account.match(/Username: (.+)/)![1].trim(), password = account.match(/Password: (.+)/)![1].trim()
  const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL, viewport: { width: Number(process.env.SINGLE_POINT_QA_WIDTH ?? 1280), height: 900 } })
  await verifyQaIsolation(context.request)
  expect((await context.request.post('/api/auth/login', { data: { username, password } })).status()).toBe(200)
  const point = { latitude: 50.6199, longitude: 26.2516 }, code = 'UA56060470010041018'
  const profile = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: code, mapLocation: { mode: 'pin', ...point, consent: true } } })
  expect(profile.status()).toBe(200)
  const category = ((await (await context.request.get('/api/categories')).json()).categories as { code: string; name: string }[]).find(item => item.code === 'grains')!
  const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect()
  const page = await context.newPage(); page.setDefaultTimeout(60000)
  const fill = async (title: string) => {
    const skip = page.getByRole('button', { name: 'Пропустити вступ' }); if (await skip.isVisible()) await skip.click()
    await page.getByLabel('Назва товару').fill(title)
    await page.getByRole('combobox', { name: 'Пошук або вибір категорії' }).fill(category.name)
    await expect(page.getByRole('option', { name: new RegExp(category.name) }).first()).toBeVisible()
    if (await skip.isVisible()) { await skip.click(); await page.getByRole('combobox', { name: 'Пошук або вибір категорії' }).fill(category.name) }
    await page.getByRole('option', { name: new RegExp(category.name) }).first().click()
    await page.getByLabel('Кількість').fill('3')
    await expect(page.locator('[data-guide="listing-location"] [role="status"]').last()).toContainText('Точку для мапи визначено')
    await page.getByRole('checkbox', { name: 'Самовивіз', exact: true }).check()
  }
  try {
    const productTitle = `QA товар ${Date.now()}`
    await page.goto('/my/products/new'); await fill(productTitle)
    await page.getByLabel('Ціна за одиницю').fill('10')
    const posted = page.waitForResponse(r => r.url().endsWith('/api/products') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Опублікувати товар' }).click()
    const created = await posted; expect(created.status(), await created.text()).toBe(201)
    const product = (await created.json()).product; expect(product.coordinates).toEqual(point)
    const legacy = [{ method: 'SELF_PICKUP', place: { settlementCode: 'UA56060250010051586', region: 'Рівненська область', publicPoint: { latitude: 50.5206, longitude: 26.2425 }, precision: 'exact', confirmCity: true } }]
    await db.query('UPDATE products SET delivery_options=$1::jsonb WHERE id=$2', [JSON.stringify(legacy), product.id])
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
    await page.getByLabel('Ціна за одиницю').fill('11')
    const priceSave = page.waitForResponse(r => r.url().endsWith(`/api/products/${product.id}`) && r.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Зберегти зміни' }).click(); expect((await priceSave).status()).toBe(200)
    expect((await db.query('SELECT delivery_options FROM products WHERE id=$1', [product.id])).rows[0].delivery_options).toEqual(legacy)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
    await page.getByRole('checkbox', { name: 'Доставка продавцем', exact: true }).check()
    page.once('dialog', dialog => dialog.dismiss()); await page.getByRole('button', { name: 'Зберегти зміни' }).click()
    expect((await db.query('SELECT delivery_options FROM products WHERE id=$1', [product.id])).rows[0].delivery_options).toEqual(legacy)
    page.once('dialog', dialog => dialog.accept())
    const transition = page.waitForResponse(r => r.url().endsWith(`/api/products/${product.id}`) && r.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Зберегти зміни' }).click(); const result = await transition; expect(result.status(), await result.text()).toBe(200)
    const saved = (await db.query('SELECT delivery_options FROM products WHERE id=$1', [product.id])).rows[0].delivery_options
    expect(saved.find((o: { method: string }) => o.method === 'SELF_PICKUP').place).toEqual(legacy[0].place)
    expect(saved.filter((o: { method: string }) => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(o.method)).every((o: { useListingPoint?: boolean }) => o.useListingPoint)).toBe(true)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
    await page.getByRole('checkbox', { name: 'Самовивіз', exact: true }).uncheck()
    const disabledSave = page.waitForResponse(r => r.url().endsWith(`/api/products/${product.id}`) && r.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Зберегти зміни' }).click(); const disabledResult = await disabledSave; expect(disabledResult.status(), await disabledResult.text()).toBe(200)
    const archived = (await db.query('SELECT delivery_location_archive FROM products WHERE id=$1', [product.id])).rows[0].delivery_location_archive
    expect(archived[0].place).toEqual(legacy[0].place)
    expect(JSON.stringify((await (await context.request.get(`/api/products/${product.id}`)).json()).product)).not.toContain('50.5206')
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
    await page.getByRole('checkbox', { name: 'Самовивіз', exact: true }).check()
    const enabledSave = page.waitForResponse(r => r.url().endsWith(`/api/products/${product.id}`) && r.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Зберегти зміни' }).click(); const enabledResult = await enabledSave; expect(enabledResult.status(), await enabledResult.text()).toBe(200)
    const enabled = (await db.query('SELECT delivery_options,delivery_location_archive FROM products WHERE id=$1', [product.id])).rows[0]
    expect(enabled.delivery_options.find((option: { method: string }) => option.method === 'SELF_PICKUP')).toEqual({ method: 'SELF_PICKUP', useListingPoint: true })
    expect(enabled.delivery_location_archive).toEqual(archived)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
    const location = page.locator('[data-guide="listing-location"]')
    await expect(location.locator('.profile-point-picker')).toHaveCount(1)
    const map = location.locator('.profile-point-picker'), bounds = (await map.boundingBox())!
    await map.click({ position: { x: bounds.width / 2 + 25, y: bounds.height / 2 + 15 } })
    const city = location.getByRole('combobox', { name: 'Публічний населений пункт' })
    await city.fill('Рівне'); await location.getByRole('option', { name: /місто, Рівне/ }).first().click()
    await location.getByRole('checkbox', { name: /автоматично визначити місто неможливо/ }).check()
    const movedResponse = page.waitForResponse(r => r.url().endsWith(`/api/products/${product.id}`) && r.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Зберегти зміни' }).click(); const moved = await movedResponse
    expect(moved.status(), await moved.text()).toBe(200)
    const movedPoint = (await moved.json()).product.coordinates
    expect(movedPoint).not.toEqual(point)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
    expect((await (await context.request.get(`/api/products/${product.id}`)).json()).product.coordinates).toEqual(movedPoint)
    await page.getByRole('button', { name: 'Скасувати', exact: true }).click()
    const requestTitle = `QA запит ${Date.now()}`
    await page.goto('/my/requests/new'); await fill(requestTitle)
    const requestPost = page.waitForResponse(r => r.url().endsWith('/api/buy-requests') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Опублікувати запит' }).click(); const requestResult = await requestPost
    expect(requestResult.status(), await requestResult.text()).toBe(201); const buyRequest = (await requestResult.json()).buyRequest; expect(buyRequest.coordinates).toEqual(point)
    await page.goto('/my/requests')
    const card = page.locator('.buy-request-card').filter({ hasText: requestTitle })
    await card.getByRole('button', { name: 'Редагувати', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Редагувати запит' })
    await dialog.locator('textarea[name="description"]').fill('Перевірений опис запиту')
    const editResponse = page.waitForResponse(r => r.url().endsWith(`/api/buy-requests/${buyRequest.id}`) && r.request().method() === 'PATCH')
    await dialog.getByRole('button', { name: 'Зберегти', exact: true }).click(); const edit = await editResponse; expect(edit.status(), await edit.text()).toBe(200)
    expect((await (await context.request.get(`/api/buy-requests/${buyRequest.id}`)).json()).buyRequest.coordinates).toEqual(point)
    await page.goto('/my/requests'); await page.locator('.buy-request-card').filter({ hasText: requestTitle }).getByRole('button', { name: 'Редагувати', exact: true }).click()
    const editDialog = page.getByRole('dialog', { name: 'Редагувати запит' }), requestLocation = editDialog.locator('[data-guide="listing-location"]'), requestMap = requestLocation.locator('.profile-point-picker')
    for (let i = 16; i > 10; i--) { await requestMap.locator('.leaflet-control-zoom-out').click(); await page.waitForTimeout(350) }
    const project = (lat: number, lon: number) => { const scale = 256 * 2 ** 10, r = lat * Math.PI / 180; return { x: scale * (lon + 180) / 360, y: scale * (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 } }
    const from = project(point.latitude, point.longitude), to = project(50.5206, 26.2425), requestBounds = (await requestMap.boundingBox())!
    await requestMap.click({ position: { x: requestBounds.width / 2 + to.x - from.x, y: requestBounds.height / 2 + to.y - from.y } })
    const requestCity = requestLocation.getByRole('combobox', { name: 'Публічний населений пункт' })
    await requestCity.fill('Здолбунів'); await requestLocation.getByRole('option', { name: /місто, Здолбунів/ }).first().click()
    await requestLocation.getByRole('checkbox', { name: /автоматично визначити місто неможливо/ }).check()
    const requestMove = page.waitForResponse(r => r.url().endsWith(`/api/buy-requests/${buyRequest.id}`) && r.request().method() === 'PATCH')
    await editDialog.getByRole('button', { name: 'Зберегти', exact: true }).click(); const movedRequest = await requestMove; expect(movedRequest.status(), await movedRequest.text()).toBe(200)
    const requestPoint = (await movedRequest.json()).buyRequest.coordinates
    expect(requestPoint.latitude).toBeCloseTo(50.5206, 2)
    await page.goto('/my/requests'); await page.locator('.buy-request-card').filter({ hasText: requestTitle }).getByRole('button', { name: 'Редагувати', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Редагувати запит' }).locator('.profile-point-picker')).toHaveCount(1)
    await page.getByRole('dialog', { name: 'Редагувати запит' }).getByRole('button', { name: 'Скасувати' }).click()
    const requestLegacy = [{ method: 'SELF_PICKUP', radiusKm: 1, place: { settlementCode: code, region: 'Рівненська область', publicPoint: point, precision: 'exact', confirmCity: true } }]
    await db.query('UPDATE buy_requests SET delivery_options=$1::jsonb WHERE id=$2', [JSON.stringify(requestLegacy), buyRequest.id])
    await page.goto('/my/requests'); await page.locator('.buy-request-card').filter({ hasText: requestTitle }).getByRole('button', { name: 'Редагувати', exact: true }).click()
    const legacyDialog = page.getByRole('dialog', { name: 'Редагувати запит' })
    await legacyDialog.getByRole('checkbox', { name: 'Доставка продавцем', exact: true }).check()
    page.once('dialog', dialog => dialog.dismiss()); await legacyDialog.getByRole('button', { name: 'Зберегти', exact: true }).click()
    expect((await db.query('SELECT delivery_options FROM buy_requests WHERE id=$1', [buyRequest.id])).rows[0].delivery_options).toEqual(requestLegacy)
    page.once('dialog', dialog => dialog.accept()); const requestTransition = page.waitForResponse(r => r.url().endsWith(`/api/buy-requests/${buyRequest.id}`) && r.request().method() === 'PATCH')
    await legacyDialog.getByRole('button', { name: 'Зберегти', exact: true }).click(); const requestTransitionResult = await requestTransition; expect(requestTransitionResult.status(), await requestTransitionResult.text()).toBe(200)
    const requestTerms = (await db.query('SELECT delivery_options FROM buy_requests WHERE id=$1', [buyRequest.id])).rows[0].delivery_options
    expect(requestTerms.find((option: { method: string }) => option.method === 'SELF_PICKUP').place).toEqual(requestLegacy[0].place)
    expect(requestTerms.filter((option: { method: string }) => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method)).every((option: { useListingPoint?: boolean }) => option.useListingPoint)).toBe(true)
    const changedProfile = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: code, mapLocation: { mode: 'pin', latitude: 50.621, longitude: 26.2516, consent: true } } })
    expect(changedProfile.status()).toBe(200)
    expect((await (await context.request.get(`/api/products/${product.id}`)).json()).product.coordinates).toEqual(movedPoint)
    expect((await (await context.request.get(`/api/buy-requests/${buyRequest.id}`)).json()).buyRequest.coordinates).toEqual(requestPoint)
    const markers = await context.request.get(`/api/map/markers?latitude=${point.latitude}&longitude=${point.longitude}&radiusKm=50&nationwide=true`)
    expect(markers.status()).toBe(200)
    const ids = (await markers.json()).markers.map((marker: { id: string }) => marker.id)
    expect(ids).toContain(product.id); expect(ids).toContain(buyRequest.id)
    await page.goto('/discover')
    await page.getByRole('searchbox', { name: /Пошук товару/ }).fill(productTitle)
    await page.getByRole('region', { name: 'Єдиний пошук на мапі' }).getByRole('button', { name: 'Знайти', exact: true }).click()
    await page.locator('.map-summary').getByRole('button', { name: /Показати товари на мапі/ }).click({ timeout: 20000 })
    await expect(page.locator('.map-summary')).toContainText(productTitle, { timeout: 60000 })
    await page.getByRole('searchbox', { name: /Пошук товару/ }).fill(requestTitle)
    const searchRadius = page.getByRole('spinbutton', { name: 'Кілометри за межі міста' }); if (await searchRadius.isVisible()) await searchRadius.fill('25')
    await page.getByRole('region', { name: 'Єдиний пошук на мапі' }).getByRole('button', { name: 'Знайти', exact: true }).click()
    await expect(page.locator('.map-summary')).toContainText(requestTitle, { timeout: 60000 })
  } finally { await db.end(); await context.close() }
})
