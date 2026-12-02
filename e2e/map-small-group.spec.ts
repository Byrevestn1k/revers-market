import { test, expect } from '@playwright/test'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires isolated QA database')
for (const width of [1280, 390, 320]) for (const samePoint of [true, false]) test(`one click reveals four listings at ${width}px (${samePoint ? 'two points' : 'four points'})`, async ({ browser }) => {
    test.setTimeout(120000)
    const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL, viewport: { width, height: 900 }, isMobile: width <= 390, hasTouch: width <= 390 })
    await verifyQaIsolation(context.request)
    const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect()
    const ids: string[] = []
    const name = `QA small group ${Date.now()} ${width}`
    try {
        const owners = (await db.query('SELECT id FROM users ORDER BY id LIMIT 2')).rows
        expect(owners).toHaveLength(2)
        const category = (await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
        for (let i = 0; i < 4; i++) {
            const offset = samePoint ? Math.floor(i / 2) * .001 : i * .01
            const row = await db.query("INSERT INTO products(owner_id,category_id,title,description,quantity,unit,price,currency,delivery_mode,geo_zone,status,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) VALUES ($1,$2,$3,'QA',1,'kg',10,'UAH','pickup','Сарни','active',ST_SetSRID(ST_MakePoint($4,$5),4326)::geography,'UA56080170010061049','Сарни','owner') RETURNING id", [owners[i % 2].id, category, `${name} ${i}`, 26.6019 + offset, 51.3379 + offset])
            ids.push(row.rows[0].id)
        }
        const page = await context.newPage()
        await page.addInitScript(() => { if (!sessionStorage.getItem('qa-small-seeded')) { sessionStorage.setItem('qa-small-seeded', '1'); sessionStorage.setItem('discoverMapState', JSON.stringify({ initialRegionZoom:null, center:{latitude:51.35,longitude:26.615}, zoom:10, radius:2, nearbyRadius:5, geoZone:'', region:'', geoSettlement:null, localCategoryId:'', deliveryMethod:'', showProducts:true, showBuyRequests:false, mapQuery:'', mapSearch:'', searchIn:'all', searchScope:'country', resultPage:1 })) } })
        let latestBounds: URLSearchParams | null = null
        await page.route('**/api/map/markers?**', route => { const url = new URL(route.request().url()); url.searchParams.set('q', name); if (url.searchParams.has('south')) latestBounds = url.searchParams; return route.continue({ url: url.toString() }) })
        await page.goto('/discover')
        const skip = page.getByRole('button', { name:'Пропустити вступ' }); if (await skip.isVisible()) await skip.click()
        const cluster = page.locator('.map-adaptive-wrap[role="button"]').filter({ has: page.locator('.map-pin[data-kind="cluster"]') })
        await expect(cluster).toHaveCount(1, { timeout: 60000 })
        if (await skip.isVisible()) await skip.click()
        if (width === 390) await cluster.click()
        else await cluster.press('Enter')
        const pins = page.locator('.map-adaptive-wrap[role="button"]').filter({ has: page.locator('.map-pin[data-kind="product"]') })
        await expect(pins).toHaveCount(4, { timeout: 30000 })
        await page.waitForTimeout(2500)
        await expect(pins).toHaveCount(4)
        await expect.poll(() => {
            if (!latestBounds) return false
            return ids.every((_, i) => {
                const offset = samePoint ? Math.floor(i / 2) * .001 : i * .01
                return 51.3379 + offset >= Number(latestBounds!.get('south')) && 51.3379 + offset <= Number(latestBounds!.get('north')) && 26.6019 + offset >= Number(latestBounds!.get('west')) && 26.6019 + offset <= Number(latestBounds!.get('east'))
            })
        }, { timeout: 10000 }).toBe(true)
        const rectangles = await pins.evaluateAll(elements => elements.map(element => { const rect = element.getBoundingClientRect(); return { x: rect.x, y: rect.y, width: rect.width, height: rect.height } }))
        for (let i = 0; i < rectangles.length; i++) for (let j = i + 1; j < rectangles.length; j++) {
            const a = rectangles[i], b = rectangles[j]
            expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y).toBe(false)
        }
        const saved = await db.query('SELECT id, ST_Y(public_location::geometry) lat, ST_X(public_location::geometry) lon FROM products WHERE id=ANY($1::uuid[])', [ids])
        for (let i = 0; i < 4; i++) {
            const offset = samePoint ? Math.floor(i / 2) * .001 : i * .01
            const row = saved.rows.find(item => item.id === ids[i])
            expect(row.lat).toBeCloseTo(51.3379 + offset, 6); expect(row.lon).toBeCloseTo(26.6019 + offset, 6)
        }
        for (let i = 0; i < 4; i++) {
            await page.locator('.map-adaptive-wrap[role="button"]').filter({ has: page.locator('.map-pin[data-kind="product"]') }).and(page.locator(`[aria-label*="${name} ${i}"]`)).press('Enter')
            await expect(page.locator('.map-listing-active')).toContainText(`${name} ${i}`)
            await page.waitForTimeout(1500)
        }
        if (samePoint && width !== 390) {
            if (await skip.isVisible()) await skip.click()
            await page.locator('.map-canvas').getByRole('button', { name: 'Zoom out' }).click()
            await expect(page.locator('.map-summary-heading').getByRole('button', { name: /Усі результати/ })).toHaveCount(0)
            await expect(page.locator('.map-pin[data-kind="cluster"]').first()).toBeVisible({ timeout: 30000 })
        }
        if (width === 390 && samePoint) {
            if (await skip.isVisible()) await skip.click()
            await page.locator('.map-listing-active').getByRole('button', { name: /Відкрити товар/ }).click()
            await expect(page).toHaveURL(new RegExp(ids[3]))
            await page.goBack()
            await expect(page.locator('.map-canvas')).toBeVisible()
            const state = await page.evaluate(() => JSON.parse(sessionStorage.getItem('discoverMapState') || '{}'))
            expect(state.showProducts).toBe(true); expect(state.showBuyRequests).toBe(false)
            const regrouped = page.locator('.map-adaptive-wrap[role="button"]').filter({ has: page.locator('.map-pin[data-kind="cluster"]') }).first()
            await expect(regrouped).toBeVisible({ timeout: 30000 })
            if (await skip.isVisible()) await skip.click()
            await regrouped.click()
            await expect(page.locator('.map-summary-heading').getByRole('button', { name: /Усі результати/ })).toBeVisible()
            await page.waitForTimeout(1500)
            await page.locator('.map-canvas').getByRole('button', { name: 'Zoom out' }).click()
            await expect(page.locator('.map-summary-heading').getByRole('button', { name: /Усі результати/ })).toHaveCount(0)
        }
    } finally {
        if (ids.length) await db.query('DELETE FROM products WHERE id=ANY($1::uuid[])', [ids])
        await db.end(); await context.close()
    }
})
