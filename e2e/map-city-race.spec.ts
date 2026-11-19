import { expect, test } from '@playwright/test'
import { randomInt, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

// Run Vite with VITE_HERE_API_KEY=qa-intercept-only; all geocode calls in this test are intercepted.
test('a late profile response does not overwrite a geocoded city', async ({ browser }) => {
    test.setTimeout(180000)
    const context = await browser.newContext({ viewport: { width: 390, height: 900 } })
    await verifyQaIsolation(context.request)
    await context.addInitScript(() => localStorage.setItem('deshchotreba-onboarding-v1', 'done'))
    const db = new Client({ connectionString: process.env.DATABASE_URL })
    await db.connect()
    let userId: string | undefined
    let releaseProfile!: () => void
    const profileGate = new Promise<void>(resolve => { releaseProfile = resolve })
    try {
        const username = 's36_race_' + randomUUID().slice(0, 8)
        const registered = await context.request.post('/api/auth/register', { data: { username, email: username + '@example.invalid', countryCode: 'UA', phone: '+38067' + String(randomInt(1000000, 10000000)), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' } })
        expect(registered.status(), await registered.text()).toBe(201)
        userId = (await registered.json()).user.id
        const rivne = { latitude: 50.6199, longitude: 26.2516 }
        const zdolbuniv = { latitude: 50.5206, longitude: 26.2425 }
        const rivneCode = 'UA56060470010041018'
        const zdolbunivCode = 'UA56060250010051586'
        const profile = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: rivneCode, mapLocation: { mode: 'pin', ...rivne, consent: true } } })
        expect(profile.status(), await profile.text()).toBe(200)
        const { categories } = await (await context.request.get('/api/categories')).json()
        const category = categories.find((item: { code: string }) => item.code === 'grains')
        const title = 'Геоперевірка ' + username
        const created = await context.request.post('/api/buy-requests', { data: { categoryId: category.id, title, description: '', delivery: 'no', quantity: 3, unit: 'kg', currency: 'UAH', geoArea: 'Здолбунів', publicLocation: { ...zdolbuniv, settlementCode: zdolbunivCode, confirmCity: true } } })
        expect(created.status(), await created.text()).toBe(201)
        const id = (await created.json()).buyRequest.id
        const page = await context.newPage()
        let profileRequested!: () => void
        const profileStarted = new Promise<void>(resolve => { profileRequested = resolve })
        await page.route('**/api/profile/me', async route => { profileRequested(); await profileGate; await route.continue() })
        let geocodeRequests = 0
        await page.route('https://geocode.search.hereapi.com/v1/geocode**', async route => {
            const url = new URL(route.request().url())
            expect(url.searchParams.get('q')).toContain('Здолбунів')
            expect(url.searchParams.get('in')).toBe('countryCode:UKR')
            geocodeRequests++
            await route.fulfill({ json: { items: [{ id: 'qa-zdolbuniv', title: 'Здолбунів', resultType: 'locality', address: { city: 'Здолбунів', county: 'Рівненський район', state: 'Рівненська область', countryCode: 'UKR' }, position: { lat: zdolbuniv.latitude, lng: zdolbuniv.longitude } }] } })
        })
        await page.goto('/map', { waitUntil: 'domcontentloaded' })
        await Promise.race([profileStarted, new Promise((_, reject) => setTimeout(() => reject(new Error('Profile request did not start')), 30000))])
        const city = page.getByRole('combobox', { name: 'Населений пункт' })
        const markerResponsePromise = page.waitForResponse(response => {
            const url = new URL(response.url())
            return url.pathname === '/api/map/markers' && url.searchParams.get('settlementCode') === zdolbunivCode && response.ok()
        }, { timeout: 30000 })
        await city.fill('Здолбунів')
        await page.getByRole('option', { name: /^місто, Здолбунів,/ }).first().click()
        await expect(city).toHaveValue(/Здолбунів/, { timeout: 30000 })
        expect(geocodeRequests).toBeGreaterThan(0)
        const profileResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/profile/me' && response.ok(), { timeout: 30000 })
        releaseProfile()
        await profileResponse
        await expect(city).toHaveValue(/Здолбунів/)
        const markerResponse = await markerResponsePromise
        const query = new URL(markerResponse.url()).searchParams
        expect(Number(query.get('latitude'))).toBeCloseTo(zdolbuniv.latitude, 4)
        expect(Number(query.get('longitude'))).toBeCloseTo(zdolbuniv.longitude, 4)
        const marker = (await markerResponse.json()).markers.find((item: { id: string }) => item.id === id)
        expect(marker).toMatchObject(zdolbuniv)
        await page.getByRole('checkbox', { name: 'Продавці' }).uncheck()
        const visibleMarker = page.locator('.leaflet-marker-icon').filter({ has: page.locator('.map-pin-request') }).first()
        await expect(visibleMarker).toBeVisible()
        await expect.poll(async () => {
            const markerBox = await visibleMarker.boundingBox(), mapBox = await page.locator('.map-canvas').boundingBox()
            if (!markerBox || !mapBox) return Infinity
            return Math.hypot(markerBox.x + markerBox.width / 2 - (mapBox.x + mapBox.width / 2), markerBox.y + markerBox.height / 2 - (mapBox.y + mapBox.height / 2))
        }, { timeout: 15000 }).toBeLessThan(80)
        await page.unroute('https://geocode.search.hereapi.com/v1/geocode**')
        await page.route('https://geocode.search.hereapi.com/v1/geocode**', route => route.fulfill({ status: 503 }))
        await city.fill('Рівне')
        await page.getByRole('option', { name: /^місто, Рівне,/ }).first().click()
        await expect(page.getByText('HERE тимчасово недоступний. Спробуйте ще раз.')).toBeVisible()
        await expect(city).toHaveValue(/Здолбунів/)
    } finally {
        releaseProfile()
        if (userId) await db.query('DELETE FROM users WHERE id = $1', [userId])
        await db.end()
        await context.close()
    }
})
