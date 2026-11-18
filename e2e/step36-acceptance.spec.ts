import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import { verifyQaIsolation } from './qa-isolation'

test('private deal address and independent request and subscription locations', async ({ browser }) => {
    test.setTimeout(300000)
    const viewport = { width: Number(process.env.STEP36_WIDTH ?? 390), height: 900 }
    const buyer = await browser.newContext({ viewport })
    const seller = await browser.newContext({ viewport }), outsider = await browser.newContext(), guest = await browser.newContext({ viewport })
    await verifyQaIsolation(buyer.request)
    for (const context of [buyer, seller, guest]) await context.addInitScript(() => localStorage.setItem('deshchotreba-onboarding-v1', 'done'))
    const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect()
    const ids: string[] = []
    const suffix = String(Date.now()).slice(-8), base = { latitude: 50.6199, longitude: 26.2516 }, code = 'UA56060470010041018'
    try {
        for (const [i, context] of [buyer, seller, outsider].entries()) {
            const username = `s36a_${i}_${suffix}`
            const response = await context.request.post('/api/auth/register', { data: { username, email: `${username}@example.invalid`, countryCode: 'UA', phone: `+38067${(Number(suffix) + i).toString().slice(-7).padStart(7, '0')}`, password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' } })
            expect(response.status(), await response.text()).toBe(201); ids.push((await response.json()).user.id)
        }
        let response = await buyer.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: code, mapLocation: { mode: 'pin', ...base, consent: true } } }); expect(response.status(), await response.text()).toBe(200)
        const categories = (await (await buyer.request.get('/api/categories')).json()).categories
        const category = categories.find((item: { code: string }) => item.code === 'grains')
        const secret = `PRIVATE-DELIVERY-${suffix}`
        response = await seller.request.post('/api/products', { data: { categoryId: category.id, title: `Товар ${suffix}`, description: '', quantity: 5, unit: 'kg', price: 145, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', address: secret, addressVisibility: 'private', publicLocation: { ...base, settlementCode: code }, status: 'active' } })
        expect(response.status(), await response.text()).toBe(201); const product = (await response.json()).product
        response = await buyer.request.post('/api/buy-requests', { data: { categoryId: category.id, title: `Потреба ${suffix}`, description: '', delivery: 'no', address: secret, quantity: 5, unit: 'kg', currency: 'UAH', geoArea: 'Рівне', publicLocation: { ...base, settlementCode: code }, fulfillmentMode: 'multiple_sellers' } })
        expect(response.status(), await response.text()).toBe(201); const request = (await response.json()).buyRequest
        response = await seller.request.post(`/api/buy-requests/${request.id}/offers`, { data: { requestKey: randomUUID(), quantity: 2, unit: 'kg', price: 145, currency: 'UAH', delivery: 'Самовивіз' } })
        expect(response.status(), await response.text()).toBe(201); const offer = (await response.json()).offer
        const revision = (await db.query('SELECT xmin::text revision FROM offers WHERE id=$1', [offer.id])).rows[0].revision
        response = await buyer.request.post(`/api/offers/${offer.id}/accept`, { data: { expectedRevision: revision, quantity: 2, selectionKey: randomUUID() } })
        expect(response.status(), await response.text()).toBe(201); const order = (await response.json()).order
        for (const context of [buyer, seller]) { const r = await context.request.get(`/api/orders/${order.id}/delivery-address`); expect(r.status()).toBe(200); expect((await r.json()).deliveryAddress).toBe(secret) }
        expect((await outsider.request.get(`/api/orders/${order.id}/delivery-address`)).status()).toBe(404)
        expect((await guest.request.get(`/api/orders/${order.id}/delivery-address`)).status()).toBe(401)
        expect((await guest.request.get(`/api/buy-requests/${request.id}/offers`)).status()).toBe(401)
        expect([403, 404]).toContain((await outsider.request.get(`/api/buy-requests/${request.id}/offers`)).status())
        const sellerOffers = await seller.request.get('/api/offers/mine'); expect(await sellerOffers.text()).not.toContain(secret)
        for (const path of [`/api/products/${product.id}`, `/api/buy-requests/${request.id}`, `/api/profiles/s36a_0_${suffix}`, '/api/buy-requests', '/api/products', '/api/map/markers?latitude=50.6199&longitude=26.2516&radiusKm=5&nearby=true']) {
            const r = await guest.request.get(path); expect(r.ok()).toBeTruthy(); expect(await r.text()).not.toContain(secret)
        }
        const page = await buyer.newPage(); page.setDefaultTimeout(30000)
        await page.goto('/orders')
        const browserAddress = await page.evaluate(async path => { const r = await fetch(path); return { status: r.status, body: await r.json() } }, `/api/orders/${order.id}/delivery-address`)
        expect(browserAddress.status).toBe(200); expect(browserAddress.body.deliveryAddress).toBe(secret)
        const buyerOrder = page.locator(`#order-${order.id}`)
        await buyerOrder.getByRole('button', { name: 'Показати адресу доставки' }).click()
        await expect(buyerOrder.getByText(`Адреса доставки: ${secret}`)).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        const sellerPage = await seller.newPage(); await sellerPage.goto('/orders')
        const sellerOrder = sellerPage.locator(`#order-${order.id}`)
        await sellerOrder.getByRole('button', { name: 'Показати адресу доставки' }).click()
        await expect(sellerOrder.getByText(`Адреса доставки: ${secret}`)).toBeVisible()
        await page.goto('/my/requests')
        await page.getByRole('button', { name: 'Редагувати', exact: true }).click()
        const section = page.locator('[data-guide="listing-location"]')
        await section.getByRole('combobox', { name: 'Місце цього оголошення' }).selectOption('profile')
        await expect(section.getByText('Використовується базова точка з профілю.', { exact: false })).toBeVisible()
        await section.getByRole('combobox', { name: 'Місце цього оголошення' }).selectOption('pin')
        const map = section.locator('.profile-point-picker'), box = (await map.boundingBox())!
        await map.click({ position: { x: box.width / 2 + 12, y: box.height / 2 + 10 } })
        await section.getByRole('combobox', { name: 'Публічний населений пункт' }).fill('Рівне')
        await section.getByRole('option', { name: /місто, Рівне/ }).first().click()
        const saved = page.waitForResponse(r => r.url().endsWith(`/api/buy-requests/${request.id}`) && r.request().method() === 'PATCH')
        await page.getByRole('button', { name: 'Зберегти', exact: true }).click(); response = await saved; expect(response.status(), await response.text()).toBe(200)
        const moved = (await (await guest.request.get(`/api/buy-requests/${request.id}`)).json()).buyRequest
        expect(moved.coordinates).not.toEqual(base)
        const markers = (await (await guest.request.get('/api/map/markers?latitude=50.6199&longitude=26.2516&radiusKm=5&nearby=true')).json()).markers
        expect(markers.find((item: { id: string }) => item.id === request.id)).toMatchObject(moved.coordinates)
        await guest.addInitScript(city => localStorage.setItem('deshchotreba.home-city', JSON.stringify(city)), { name: 'Рівне', ...base })
        const mapPage = await guest.newPage(); await mapPage.goto('/map')
        await mapPage.getByPlaceholder('Наприклад, велосипед Trek').fill(request.title)
        await mapPage.getByRole('button', { name: 'Знайти', exact: true }).click()
        await expect(mapPage.locator('.leaflet-marker-icon').filter({ has: mapPage.locator('.map-pin-request') })).toBeVisible({ timeout: 60000 })
        const marker = mapPage.locator('.leaflet-marker-icon').filter({ has: mapPage.locator('.map-pin-request') }); await marker.click()
        await expect(mapPage.getByText(request.title).first()).toBeVisible()
        await page.goto('/my/requests'); await page.getByRole('button', { name: 'Редагувати', exact: true }).click()
        await expect(page.locator('[data-guide="listing-location"] .profile-public-pin')).toBeVisible()
        await page.goto('/settings/demand-subscriptions'); await page.getByRole('button', { name: 'Додати підписку' }).click()
        const form = page.getByRole('form', { name: 'Нова підписка' })
        await form.getByRole('combobox', { name: 'Пошук або вибір категорії' }).fill(category.name)
        await form.getByRole('option', { name: new RegExp(category.name) }).first().click()
        await form.getByRole('combobox', { name: 'Країна, область або населений пункт' }).fill('Рівне')
        await form.getByRole('option', { name: /^місто, Рівне, .*Рівненська область/ }).click()
        await form.getByRole('checkbox', { name: 'Шукати в радіусі від вибраної точки' }).check()
        await form.getByRole('checkbox', { name: 'Можна домовитися', exact: true }).check()
        await form.getByRole('button', { name: 'Використати базову точку профілю' }).click()
        const subMap = form.locator('.profile-point-picker'), subBox = (await subMap.boundingBox())!
        await subMap.click({ position: { x: subBox.width / 2 + 8, y: subBox.height / 2 + 8 } })
        const posted = page.waitForResponse(r => r.url().endsWith('/api/demand-subscriptions') && r.request().method() === 'POST')
        await form.getByRole('button', { name: 'Зберегти підписку' }).click(); response = await posted; expect(response.status(), await response.text()).toBe(201)
        const subscription = (await response.json()).subscription; expect(subscription.center).not.toEqual(base)
        await page.getByRole('button', { name: 'Редагувати', exact: true }).click(); await expect(page.getByRole('form', { name: 'Редагування підписки' }).locator('.profile-public-pin')).toBeVisible()
        const profile = (await (await buyer.request.get('/api/profile/me')).json()).profile; expect(profile.mapLocation.latitude).toBe(base.latitude)
        response = await buyer.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: code, mapLocation: { mode: 'pin', latitude: 50.6202, longitude: base.longitude, consent: true } } }); expect(response.status()).toBe(200)
        expect((await (await guest.request.get(`/api/buy-requests/${request.id}`)).json()).buyRequest.coordinates).toEqual(moved.coordinates)
        expect((await (await buyer.request.get(`/api/demand-subscriptions/${subscription.id}`)).json()).subscription.center).toEqual(subscription.center)
        expect((await guest.request.get(`/api/demand-subscriptions/${subscription.id}`)).status()).toBe(401)
    } finally {
        await verifyQaIsolation(buyer.request)
        await db.query('DELETE FROM orders WHERE buyer_id = ANY($1::uuid[]) OR seller_id = ANY($1::uuid[])', [ids])
        await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids]); await db.end()
        await Promise.all([buyer.close(), seller.close(), outsider.close(), guest.close()])
    }
})
