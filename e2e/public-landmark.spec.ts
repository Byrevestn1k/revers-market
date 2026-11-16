import { expect, test, type Page, type Locator } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'

const database = process.env.DATABASE_URL
const accountsFile = process.env.STEP36_QA_ACCOUNTS
test.skip(!database || new URL(database).pathname !== '/step36_redesign_qa' || !accountsFile, 'Requires the isolated Step 36 QA database and local accounts')

test('public landmark forms on mobile and desktop', async ({ browser }) => {
    test.setTimeout(300000)
    const accountBlock = readFileSync(accountsFile!, 'utf8').replace(/\r\n/g, '\n').split('## Hybrid\n')[1].split('\n## ')[0]
    const username = accountBlock.match(/Username: (.+)/)![1].trim()
    const password = accountBlock.match(/Password: (.+)/)![1].trim()
    const context = await browser.newContext()
    const db = new Client({ connectionString: database })
    await db.connect()
    try {
        const registration = await context.request.post('/api/auth/register', { data: { username, email: 'step36-landmark@example.invalid', countryCode: 'UA', phone: '+380501234567', password, passwordConfirmation: password } })
        expect(registration.status()).toBe(201)
        await db.query("UPDATE users SET location_display='Рівне', settlement_code='UA56060470010041018', map_location_mode='pin', public_latitude=50.6199, public_longitude=26.2516 WHERE username_normalized=$1", [username.toLowerCase()])
        const page = await context.newPage(); page.setDefaultTimeout(60000)
        const chooseRivne = async (scope: Page | Locator) => {
            await scope.getByRole('combobox', { name: 'Публічний населений пункт' }).fill('Рівне')
            await scope.getByRole('option', { name: /місто, Рівне/ }).first().click()
        }
        const moveToZdolbuniv = async (scope: Page | Locator, point: { latitude: number; longitude: number }) => {
            const map = scope.locator('.profile-point-picker')
            for (let i = 0; i < 6; i++) await map.locator('.leaflet-control-zoom-out').click()
            const project = (latitude: number, longitude: number) => {
                const scale = 256 * 2 ** 10
                const radians = latitude * Math.PI / 180
                return { x: scale * (longitude + 180) / 360, y: scale * (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 }
            }
            const from = project(point.latitude, point.longitude), to = project(50.5206, 26.2425)
            const bounds = (await map.boundingBox())!
            await map.click({ position: { x: bounds.width / 2 + to.x - from.x, y: bounds.height / 2 + to.y - from.y } })
            await scope.getByRole('combobox', { name: 'Публічний населений пункт' }).fill('Здолбунів')
            await scope.getByRole('option', { name: /місто, Здолбунів/ }).first().click()
        }
        for (const width of (process.env.STEP36_FAST ? [] : [320, 390, 768, 1024, 1280, 1440])) {
            await page.setViewportSize({ width, height: 900 })
            for (const path of ['/my/products/new', '/my/requests/new']) {
                await page.goto(path)
                await expect(page.getByText('Оберіть місце, яке ви дозволяєте бачити іншим користувачам.', { exact: false })).toBeVisible({ timeout: 60000 })
                const skipIntro = page.getByRole('button', { name: 'Пропустити вступ' })
                if (await skipIntro.isVisible()) await skipIntro.click()
                const toggle = page.getByRole('checkbox', { name: 'Показувати точне місце' })
                await expect(toggle).not.toBeChecked()
                await page.locator('.profile-point-picker').click({ position: { x: 100, y: 100 } })
                await chooseRivne(page)
                await expect(page.getByRole('checkbox', { name: 'Дозволяю показувати вибрану точку іншим' })).toBeChecked()
                await toggle.check()
                await expect(page.getByText('Використовуйте для магазину, торгової точки', { exact: false })).toBeVisible({ timeout: 60000 })
                await toggle.uncheck()
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
            }
        }
        await page.setViewportSize({ width: Number(process.env.STEP36_WIDTH ?? 1280), height: 900 })
        const categories = (await (await context.request.get('/api/categories')).json()).categories as { code: string; name: string }[]
        const category = categories.find(item => item.code === 'grains')!
        const fillBasics = async (title: string) => {
            await page.getByLabel('Назва товару').fill(title)
            await page.getByRole('combobox', { name: 'Пошук або вибір категорії' }).fill(category.name)
            await page.getByRole('option', { name: new RegExp(category.name) }).first().click()
            await page.getByLabel('Кількість').fill('3')
            const map = page.locator('.profile-point-picker')
            const bounds = (await map.boundingBox())!
            await map.click({ position: { x: bounds.width / 2 + 5, y: bounds.height / 2 + 5 } })
            await chooseRivne(page)
            await page.getByRole('checkbox', { name: 'Можна домовитися' }).check()
        }
        await page.goto('/my/products/new')
        await expect(page.getByText('Оберіть місце, яке ви дозволяєте бачити іншим користувачам.', { exact: false })).toBeVisible({ timeout: 60000 })
        const skipIntro = page.getByRole('button', { name: 'Пропустити вступ' })
        if (await skipIntro.isVisible()) await skipIntro.click()
        const productTitle = `Landmark UI product ${Date.now()}`
        await fillBasics(productTitle)
        const manualConfirmation = page.getByRole('checkbox', { name: /Якщо автоматично визначити місто неможливо/ })
        await expect(manualConfirmation).not.toBeChecked()
        await manualConfirmation.check()
        await manualConfirmation.uncheck()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        await page.getByRole('button', { name: 'Центр допомоги' }).click()
        await page.getByRole('button', { name: 'Закрити допомогу' }).click()
        await expect(page.getByLabel('Назва товару')).toHaveValue(productTitle)
        await expect(page.getByRole('checkbox', { name: 'Дозволяю показувати вибрану точку іншим' })).toBeChecked()
        await page.getByLabel('Ціна за одиницю').fill('10')
        const productPosted = page.waitForResponse(response => response.url().endsWith('/api/products') && response.request().method() === 'POST')
        await page.getByRole('button', { name: 'Опублікувати товар' }).click()
        const productResponse = await productPosted
        expect(productResponse.status(), JSON.stringify(await productResponse.json())).toBe(201)
        const product = (await productResponse.json()).product
        expect(product.coordinates).toMatchObject({ latitude: productResponse.request().postDataJSON().publicLocation.latitude, longitude: productResponse.request().postDataJSON().publicLocation.longitude })
        expect(product.showExactLocation).toBe(false)
        await page.goto(`/products/${product.id}`)
        await page.getByRole('button', { name: 'Редагувати товар' }).click()
        await moveToZdolbuniv(page, product.coordinates)
        await page.getByRole('checkbox', { name: 'Показувати точне місце' }).check()
        const productSaved = page.waitForResponse(response => response.url().endsWith(`/api/products/${product.id}`) && response.request().method() === 'PATCH')
        await page.getByRole('button', { name: 'Зберегти зміни' }).click()
        const productPatch = await productSaved
        expect(productPatch.status()).toBe(200)
        const updatedProduct = (await (await context.request.get(`/api/products/${product.id}`)).json()).product
        expect(updatedProduct.showExactLocation).toBe(true)
        expect(updatedProduct.settlement.name).toBe('Здолбунів')
        expect(updatedProduct.coordinates).toMatchObject({ latitude: productPatch.request().postDataJSON().publicLocation.latitude, longitude: productPatch.request().postDataJSON().publicLocation.longitude })

        await page.goto('/my/requests/new')
        const requestTitle = `Landmark UI request ${Date.now()}`
        await fillBasics(requestTitle)
        await page.getByRole('checkbox', { name: 'Показувати точне місце' }).check()
        const requestPosted = page.waitForResponse(response => response.url().endsWith('/api/buy-requests') && response.request().method() === 'POST')
        await page.getByRole('button', { name: 'Опублікувати запит' }).click()
        const requestResponse = await requestPosted
        expect(requestResponse.status(), JSON.stringify(await requestResponse.json())).toBe(201)
        const buy = (await requestResponse.json()).buyRequest
        expect(buy.coordinates).toMatchObject({ latitude: requestResponse.request().postDataJSON().publicLocation.latitude, longitude: requestResponse.request().postDataJSON().publicLocation.longitude })
        expect(buy.showExactLocation).toBe(true)
        await page.goto('/my/requests')
        await page.locator('.buy-request-card').filter({ hasText: requestTitle }).getByRole('button', { name: 'Редагувати' }).click()
        const dialog = page.getByRole('dialog', { name: 'Редагувати запит' })
        await expect(dialog.getByRole('checkbox', { name: 'Показувати точне місце' })).toBeChecked()
        await moveToZdolbuniv(dialog, buy.coordinates)
        await dialog.getByRole('checkbox', { name: 'Показувати точне місце' }).uncheck()
        const requestSaved = page.waitForResponse(response => response.url().endsWith(`/api/buy-requests/${buy.id}`) && response.request().method() === 'PATCH')
        await dialog.getByRole('button', { name: 'Зберегти' }).click()
        const requestPatch = await requestSaved
        expect(requestPatch.status(), JSON.stringify({ result: await requestPatch.json(), location: requestPatch.request().postDataJSON().publicLocation })).toBe(200)
        const updatedRequest = (await (await context.request.get(`/api/buy-requests/${buy.id}`)).json()).buyRequest
        expect(updatedRequest.showExactLocation).toBe(false)
        expect(updatedRequest.settlement.name).toBe('Здолбунів')
        expect(updatedRequest.coordinates).toMatchObject({ latitude: requestPatch.request().postDataJSON().publicLocation.latitude, longitude: requestPatch.request().postDataJSON().publicLocation.longitude })
        await page.goto(`/products/${product.id}`)
        await expect(page.getByText('Точне місце', { exact: true })).toBeVisible()
        await page.goto(`/buy-requests/${buy.id}`)
        await expect(page.getByText('Орієнтовне місце', { exact: true })).toBeVisible()
    } finally {
        await context.close()
        await db.query('DELETE FROM users WHERE username_normalized=$1', [username.toLowerCase()])
        await db.end()
    }
})
