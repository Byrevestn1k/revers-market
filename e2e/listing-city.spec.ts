import { expect, test } from '@playwright/test'
import { randomInt, randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

test('publishes from the city chosen for the listing with or without a profile point', async ({ browser }) => {
    test.setTimeout(240000)
    const context = await browser.newContext({ viewport: { width: 390, height: 900 } })
    await verifyQaIsolation(context.request)
    await context.addInitScript(() => localStorage.setItem('deshchotreba-onboarding-v1', 'done'))
    const db = new Client({ connectionString: process.env.DATABASE_URL })
    await db.connect()
    let userId: string | undefined
    try {
        const username = 's36_city_' + randomUUID().slice(0, 8)
        const registered = await context.request.post('/api/auth/register', { data: { username, email: username + '@example.invalid', countryCode: 'UA', phone: '+38067' + String(randomInt(1000000, 10000000)), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' } })
        expect(registered.status(), await registered.text()).toBe(201)
        userId = (await registered.json()).user.id
        const profile = async () => {
            const { profile } = await (await context.request.get('/api/profile/me')).json()
            return { location: profile.location, settlement: profile.settlement, mapLocation: profile.mapLocation }
        }
        const empty = await profile()
        expect(empty.location).toBeFalsy()
        expect(empty.settlement).toBeFalsy()
        expect(empty.mapLocation?.latitude ?? null).toBeNull()
        const { categories } = await (await context.request.get('/api/categories')).json()
        const category = categories.find((item: { code: string }) => item.code === 'grains')
        const page = await context.newPage()
        page.setDefaultTimeout(25000)
        // Exercise manual city selection even in environments with browser reverse geocoding configured.
        await page.route('https://revgeocode.search.hereapi.com/**', route => route.abort())
        const section = page.locator('[data-guide="listing-location"]')
        const map = section.locator('.profile-point-picker')
        const city = section.getByRole('combobox', { name: 'Публічний населений пункт' })
        const mode = section.getByRole('combobox', { name: 'Місце цього оголошення' })
        const base = { latitude: 50.6199, longitude: 26.2516 }
        const rivne = 'UA56060470010041018'
        const zdolbuniv = 'UA56060250010051586'
        const create = async (kind: 'product' | 'buyRequest', place: 'rivne' | 'base' | 'zdolbuniv', checkMissing = false) => {
            const product = kind === 'product'
            const path = product ? '/api/products' : '/api/buy-requests'
            await page.goto(product ? '/my/products/new' : '/my/requests/new')
            await page.getByLabel('Назва товару').fill(`Geo ${kind} ${place} ${username}`)
            await page.getByRole('combobox', { name: 'Пошук або вибір категорії' }).fill(category.name)
            await page.getByRole('option', { name: new RegExp(category.name) }).first().click()
            await page.getByLabel('Кількість').fill('3')
            await expect(mode).toBeEnabled()
            if (product) await page.getByLabel('Ціна за одиницю').fill('10')
            await page.getByRole('checkbox', { name: 'Можна домовитися', exact: true }).check()
            const submit = page.getByRole('button', { name: product ? 'Опублікувати товар' : 'Опублікувати запит' })
            if (place !== 'base') {
                await mode.selectOption('pin')
                if (place === 'zdolbuniv') {
                    const zoomOut = map.locator('.leaflet-control-zoom-out')
                    await zoomOut.click()
                    await page.waitForTimeout(350)
                    await zoomOut.click()
                    await page.waitForTimeout(350)
                }
                const box = (await map.boundingBox())!
                await map.click({ position: { x: box.width / 2 - 7, y: box.height / 2 + (place === 'rivne' ? 7 : 112) } })
                if (checkMissing) {
                    const createRequests: string[] = []
                    const record = (request: import('@playwright/test').Request) => {
                        if (request.method() === 'POST' && new URL(request.url()).pathname === path) createRequests.push(request.url())
                    }
                    page.on('request', record)
                    await submit.click()
                    await expect(section.getByText('Оберіть населений пункт публічного орієнтира.')).toBeVisible()
                    expect(createRequests).toEqual([])
                    page.off('request', record)
                }
                const name = place === 'rivne' ? 'Рівне' : 'Здолбунів'
                await city.fill(name)
                await section.getByRole('option', { name: new RegExp('^місто, ' + name + ',') }).first().click()
                await section.getByRole('checkbox', { name: /Якщо автоматично визначити місто/ }).check()
            } else {
                await expect(mode).toHaveValue('profile')
                await expect(section.getByText('✓ Точку для мапи визначено')).toBeVisible()
            }
            if (place === 'zdolbuniv') {
                await page.route('**/api/profile/me', async route => {
                    await new Promise(resolve => setTimeout(resolve, 2000))
                    await route.continue()
                })
            }
            const [response] = await Promise.all([
                page.waitForResponse(result => new URL(result.url()).pathname === path && result.request().method() === 'POST'),
                submit.click(),
            ])
            expect(response.status(), await response.text()).toBe(201)
            if (place === 'zdolbuniv') {
                await expect(page).toHaveURL(/\/map$/)
                await expect(page.getByRole('combobox', { name: 'Населений пункт' })).toHaveValue(/Здолбунів/)
                await page.waitForTimeout(2200)
                await expect(page.getByRole('combobox', { name: 'Населений пункт' })).toHaveValue(/Здолбунів/)
                await page.unroute('**/api/profile/me')
            }
            const sent = response.request().postDataJSON()
            const code = place === 'zdolbuniv' ? zdolbuniv : rivne
            expect(sent.publicLocation.settlementCode).toBe(code)
            const listing = (await response.json())[kind]
            const stored = (await (await context.request.get(`${path}/${listing.id}`)).json())[kind]
            const { latitude, longitude } = sent.publicLocation
            expect(stored.settlement.code).toBe(code)
            expect(stored.coordinates).toEqual({ latitude, longitude })
            if (place === 'base') expect(stored.coordinates).toEqual(base)
            else expect(stored.coordinates).not.toEqual(base)
        }
        await create('product', 'rivne', true)
        await create('buyRequest', 'rivne', true)
        expect(await profile()).toEqual(empty)
        const updated = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: rivne, mapLocation: { mode: 'pin', ...base, consent: true } } })
        expect(updated.status(), await updated.text()).toBe(200)
        const withBase = await profile()
        await page.goto('/map')
        const searchCity = page.getByRole('combobox', { name: 'Населений пункт' })
        await expect(searchCity).toHaveValue(/Рівне/, { timeout: 30000 })
        await page.route('**/api/profile/me', async route => {
            await new Promise(resolve => setTimeout(resolve, 3000))
            await route.continue()
        })
        await page.reload({ waitUntil: 'domcontentloaded' })
        await searchCity.fill('Здолбунів')
        await page.getByRole('option', { name: /^місто, Здолбунів,/ }).first().click()
        await page.waitForTimeout(3500)
        await expect(searchCity).toHaveValue(/Здолбунів/)
        await page.unroute('**/api/profile/me')
        await create('product', 'base')
        await create('buyRequest', 'base')
        await create('product', 'zdolbuniv')
        await create('buyRequest', 'zdolbuniv')
        expect(await profile()).toEqual(withBase)
    } finally {
        if (userId) await db.query('DELETE FROM users WHERE id = $1', [userId])
        await db.end()
        await context.close()
    }
})
