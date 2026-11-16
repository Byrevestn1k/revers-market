import { expect, test, type Page, type Locator } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

const database = process.env.DATABASE_URL
const accountsFile = process.env.STEP36_QA_ACCOUNTS
test.skip(!database || new URL(database).hostname !== '127.0.0.1' || new URL(database).port !== '55443' || new URL(database).pathname !== '/step36_redesign_qa' || process.env.E2E_BASE_URL !== 'http://127.0.0.1:5181' || !accountsFile, 'Requires the isolated Step 36 QA API, database and local accounts')

test('profile point, listing points and delivery centers remain independent', async ({ browser }) => {
    test.setTimeout(300000)
    const account = readFileSync(accountsFile!, 'utf8').replace(/\r\n/g, '\n').split('## Hybrid\n')[1].split('\n## ')[0]
    const username = `${account.match(/Username: (.+)/)![1].trim()}${process.env.STEP36_WIDTH ?? '1280'}`, password = account.match(/Password: (.+)/)![1].trim()
    const context = await browser.newContext({ viewport: { width: Number(process.env.STEP36_WIDTH ?? 1280), height: 900 } })
    const guest = await browser.newContext()
    await verifyQaIsolation(context.request)
    const db = new Client({ connectionString: database })
    await db.connect()
    const rivne = { latitude: 50.6199, longitude: 26.2516 }, rivneCode = 'UA56060470010041018'
    try {
        expect((await context.request.post('/api/auth/register', { data: { username, email: `step36-landmark-${process.env.STEP36_WIDTH ?? '1280'}@example.invalid`, countryCode: 'UA', phone: `+38050${String(Number(process.env.STEP36_WIDTH ?? 1280)).padStart(7, '0')}`, password, passwordConfirmation: password } })).status()).toBe(201)
        const profile = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: rivneCode, mapLocation: { mode: 'pin', ...rivne, consent: true } } })
        expect(profile.status(), await profile.text()).toBe(200)
        const page = await context.newPage(); page.setDefaultTimeout(60000)
        const category = ((await (await context.request.get('/api/categories')).json()).categories as { id: string; code: string; name: string }[]).find(item => item.code === 'grains')!
        const fillBasics = async (title: string) => {
            await page.getByLabel('Назва товару').fill(title)
            await page.getByRole('combobox', { name: 'Пошук або вибір категорії' }).fill(category.name)
            await page.getByRole('option', { name: new RegExp(category.name) }).first().click()
            await page.getByLabel('Кількість').fill('3')
        }
        const chooseZdolbuniv = async (scope: Page | Locator, point: { latitude: number; longitude: number }, zoom: number) => {
            const section = scope.locator('[data-guide="listing-location"]'), map = section.locator('.profile-point-picker')
            await section.getByRole('combobox', { name: 'Місце цього оголошення' }).selectOption('pin')
            for (let i = zoom; i > 10; i--) { await map.locator('.leaflet-control-zoom-out').click(); await page.waitForTimeout(350) }
            const project = (latitude: number, longitude: number) => { const scale = 256 * 2 ** 10, radians = latitude * Math.PI / 180; return { x: scale * (longitude + 180) / 360, y: scale * (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 } }
            const from = project(point.latitude, point.longitude), to = project(50.5206, 26.2425), bounds = (await map.boundingBox())!
            await map.click({ position: { x: bounds.width / 2 + to.x - from.x, y: bounds.height / 2 + to.y - from.y } })
            await section.getByRole('combobox', { name: 'Публічний населений пункт' }).fill('Здолбунів')
            await section.getByRole('option', { name: /місто, Здолбунів/ }).first().click()
        }
        const createProduct = async (title: string, otherPlace: boolean) => {
            await page.goto('/my/products/new')
            await expect(page.getByText('Виберіть місце, яке не заперечуєте показувати іншим.', { exact: false })).toBeVisible({ timeout: 60000 })
            const skipIntro = page.getByRole('button', { name: 'Пропустити вступ' }); if (await skipIntro.isVisible()) await skipIntro.click()
            await fillBasics(title)
            await expect(page.locator('[data-guide="listing-location"] [role="status"]').last()).toContainText('Точку для мапи визначено')
            if (otherPlace) await chooseZdolbuniv(page, rivne, 12)
            await page.getByRole('checkbox', { name: 'Самовивіз', exact: true }).check()
            await page.getByLabel('Ціна за одиницю').fill('10')
            await page.getByRole('button', { name: 'Центр допомоги' }).click(); await page.getByRole('button', { name: 'Закрити допомогу' }).click()
            await expect(page.getByLabel('Назва товару')).toHaveValue(title)
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
            const posted = page.waitForResponse(response => response.url().endsWith('/api/products') && response.request().method() === 'POST')
            await page.getByRole('button', { name: 'Опублікувати товар' }).click()
            const response = await posted; expect(response.status(), await response.text()).toBe(201)
            return (await response.json()).product
        }
        const first = await createProduct(`MVP base ${Date.now()}`, false)
        expect(first.coordinates).toEqual(rivne)
        expect(first.deliveryOptions[0].place.publicPoint).toEqual(rivne)
        const second = await createProduct(`MVP other ${Date.now()}`, true)
        expect(second.settlement.name).toBe('Здолбунів')
        const afterListings = (await (await context.request.get('/api/profile/me')).json()).profile
        expect({ latitude: afterListings.mapLocation.latitude, longitude: afterListings.mapLocation.longitude }).toEqual(rivne)

        await page.goto('/my/requests/new')
        await expect(page.getByText('Виберіть місце, яке не заперечуєте показувати іншим.', { exact: false })).toBeVisible({ timeout: 60000 })
        await fillBasics(`MVP request ${Date.now()}`)
        await expect(page.locator('[data-guide="listing-location"] [role="status"]').last()).toContainText('Точку для мапи визначено')
        await chooseZdolbuniv(page, rivne, 12)
        await page.getByRole('checkbox', { name: 'Самовивіз', exact: true }).check()
        const posted = page.waitForResponse(response => response.url().endsWith('/api/buy-requests') && response.request().method() === 'POST')
        await page.getByRole('button', { name: 'Опублікувати запит' }).click()
        const response = await posted; expect(response.status(), await response.text()).toBe(201)
        const buy = (await response.json()).buyRequest
        expect(buy.settlement.name).toBe('Здолбунів')
        expect(buy.deliveryOptions[0].place.publicPoint).toEqual(buy.coordinates)
        const subscriptionResponse = await context.request.post('/api/demand-subscriptions', { data: { categoryId: category.id, countryCodes: ['UA'], center: buy.coordinates, radiusKm: 10, deliveryOptions: [{ method: 'FLEXIBLE' }] } })
        expect(subscriptionResponse.status(), await subscriptionResponse.text()).toBe(201)
        const subscription = (await subscriptionResponse.json()).subscription
        expect(subscription.center).toEqual(buy.coordinates)
        expect((await guest.request.get(`/api/demand-subscriptions/${subscription.id}`)).status()).toBe(401)
        await page.goto(`/products/${first.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
        const deliveryMap = page.locator('.delivery-place .profile-point-picker').first(), deliveryBounds = (await deliveryMap.boundingBox())!
        await deliveryMap.click({ position: { x: deliveryBounds.width / 2 + 30, y: deliveryBounds.height / 2 + 15 } })
        const deliverySaved = page.waitForResponse(result => result.url().endsWith(`/api/products/${first.id}`) && result.request().method() === 'PATCH')
        await page.getByRole('button', { name: 'Зберегти зміни' }).click()
        expect((await deliverySaved).status()).toBe(200)
        const deliveryUpdated = (await (await guest.request.get(`/api/products/${first.id}`)).json()).product
        expect(deliveryUpdated.coordinates).toEqual(first.coordinates)
        expect(deliveryUpdated.deliveryOptions[0].place.publicPoint).not.toEqual(first.coordinates)
        const beforeDelivery = deliveryUpdated.deliveryOptions
        await page.goto(`/products/${first.id}`); await page.getByRole('button', { name: 'Редагувати товар' }).click()
        await chooseZdolbuniv(page, first.coordinates, 16)
        const saved = page.waitForResponse(result => result.url().endsWith(`/api/products/${first.id}`) && result.request().method() === 'PATCH')
        await page.getByRole('button', { name: 'Зберегти зміни' }).click()
        const savedResponse = await saved; expect(savedResponse.status(), await savedResponse.text()).toBe(200)
        const moved = (await (await guest.request.get(`/api/products/${first.id}`)).json()).product
        expect(moved.settlement.name).toBe('Здолбунів')
        expect(moved.deliveryOptions).toEqual(beforeDelivery)
        const beforeProfileChange = { second: second.coordinates, buy: buy.coordinates, first: moved.coordinates }
        const changed = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: rivneCode, mapLocation: { mode: 'pin', latitude: 50.6202, longitude: 26.2516, consent: true } } })
        expect(changed.status(), await changed.text()).toBe(200)
        expect((await (await guest.request.get(`/api/products/${first.id}`)).json()).product.coordinates).toEqual(beforeProfileChange.first)
        expect((await (await guest.request.get(`/api/products/${second.id}`)).json()).product.coordinates).toEqual(beforeProfileChange.second)
        expect((await (await guest.request.get(`/api/buy-requests/${buy.id}`)).json()).buyRequest.coordinates).toEqual(beforeProfileChange.buy)
        expect((await (await context.request.get(`/api/demand-subscriptions/${subscription.id}`)).json()).subscription.center).toEqual(beforeProfileChange.buy)
        const city = await guest.request.get('/api/map/markers', { params: { latitude: 50.5206, longitude: 26.2425, radiusKm: 5, nearby: true, geoSettlementCode: 'UA56060250010051586' } })
        expect((await city.json()).markers.map((item: { id: string }) => item.id)).toEqual(expect.arrayContaining([first.id, second.id, buy.id]))
    } finally {
        await context.close(); await guest.close()
        await db.query('DELETE FROM users WHERE username_normalized=$1', [username.toLowerCase()]); await db.end()
    }
})
