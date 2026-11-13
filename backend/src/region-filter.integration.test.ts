import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { getSettlement } from './settlements.js'

const hasDatabase = Boolean(process.env.DATABASE_URL)

if (hasDatabase) {
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')

    describe('region filtering HTTP integration', () => {
        it('keeps products, buy requests, and map markers inside the selected oblast', async () => {
            const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`
            const sellerPayload = { username: `region_seller_${suffix}`, email: `region_seller_${suffix}@example.com`, countryCode: 'UA', phone: `+38050${suffix.slice(-7)}`, password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' }
            const buyerPayload = { username: `region_buyer_${suffix}`, email: `region_buyer_${suffix}@example.com`, countryCode: 'UA', phone: `+38063${suffix.slice(-7)}`, password: 'AnotherPassword2', passwordConfirmation: 'AnotherPassword2' }
            const seller = request.agent(createApp())
            const buyer = request.agent(createApp())
            const guest = request(createApp())
            try {
                expect((await seller.post('/api/auth/register').send(sellerPayload)).status).toBe(201)
                expect((await buyer.post('/api/auth/register').send(buyerPayload)).status).toBe(201)
                const category = (await guest.get('/api/categories')).body.categories.find((item: { code: string }) => item.code === 'grains')
                const rivne = getSettlement('UA56060470010041018')!
                const kyiv = getSettlement('UA80000000000093317')!
                expect(category).toBeDefined(); expect(rivne).toBeDefined(); expect(kyiv).toBeDefined()

                const rivneProduct = await seller.post('/api/products').send({ categoryId: category.id, title: `Рівненський товар ${suffix}`, description: suffix, quantity: 10, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: rivne.name, settlementCode: rivne.code, latitude: 50.6199, longitude: 26.2516, mapLocationMode: 'pin', status: 'active' })
                const kyivProduct = await seller.post('/api/products').send({ categoryId: category.id, title: `Київський товар ${suffix}`, description: suffix, quantity: 10, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: kyiv.name, settlementCode: kyiv.code, latitude: 50.4501, longitude: 30.5234, mapLocationMode: 'pin', status: 'active' })
                const rivneRequest = await buyer.post('/api/buy-requests').send({ categoryId: category.id, title: `Рівненський запит ${suffix}`, description: suffix, quantity: 10, unit: 'kg', currency: 'UAH', minPrice: 1, maxPrice: 10, receiptMethod: 'SELF_PICKUP', countryCode: 'UA', geoArea: rivne.name, settlementCode: rivne.code, latitude: 50.6199, longitude: 26.2516, mapLocationMode: 'pin', fulfillmentMode: 'multiple_sellers' })
                const kyivRequest = await buyer.post('/api/buy-requests').send({ categoryId: category.id, title: `Київський запит ${suffix}`, description: suffix, quantity: 10, unit: 'kg', currency: 'UAH', minPrice: 1, maxPrice: 10, receiptMethod: 'SELF_PICKUP', countryCode: 'UA', geoArea: kyiv.name, settlementCode: kyiv.code, latitude: 50.4501, longitude: 30.5234, mapLocationMode: 'pin', fulfillmentMode: 'multiple_sellers' })
                expect([rivneProduct.status, kyivProduct.status, rivneRequest.status, kyivRequest.status]).toEqual([201, 201, 201, 201])

                const products = await guest.get('/api/products').query({ region: 'Рівненська область', q: suffix })
                expect(products.status).toBe(200)
                expect(products.body.products.map((item: { id: string }) => item.id)).toContain(rivneProduct.body.product.id)
                expect(products.body.products.map((item: { id: string }) => item.id)).not.toContain(kyivProduct.body.product.id)
                const buyRequests = await guest.get('/api/buy-requests').query({ countryCode: 'UA', region: 'Рівненська область' })
                expect(buyRequests.status).toBe(200)
                expect(buyRequests.body.buyRequests.map((item: { id: string }) => item.id)).toContain(rivneRequest.body.buyRequest.id)
                expect(buyRequests.body.buyRequests.map((item: { id: string }) => item.id)).not.toContain(kyivRequest.body.buyRequest.id)
                const markers = await guest.get('/api/map/markers').query({ latitude: 50.6199, longitude: 26.2516, nationwide: 'true', region: 'Рівненська область', q: suffix })
                expect(markers.status).toBe(200)
                const markerIds = markers.body.markers.map((item: { id: string }) => item.id)
                expect(markerIds).toEqual(expect.arrayContaining([rivneProduct.body.product.id, rivneRequest.body.buyRequest.id]))
                expect(markerIds).not.toEqual(expect.arrayContaining([kyivProduct.body.product.id, kyivRequest.body.buyRequest.id]))
                const geoQuery = { latitude: 49, longitude: 31, nationwide: 'true', q: suffix }
                const regions = await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'region' })
                expect(regions.status, JSON.stringify(regions.body)).toBe(200)
                expect(regions.body.markers).toEqual([])
                expect(regions.body.total).toBe(4)
                expect(regions.body.groups.map((group: { name: string; count: number; productCount: number; buyRequestCount: number }) =>
                    [group.name, group.count, group.productCount, group.buyRequestCount])).toEqual(expect.arrayContaining([
                    ['Рівненська область', 2, 1, 1], ['Київ', 2, 1, 1],
                ]))
                const districts = await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'district', region: 'Рівненська область' })
                expect(districts.status, JSON.stringify(districts.body)).toBe(200)
                expect(districts.body.groups).toEqual([expect.objectContaining({ name: rivne.district, count: 2, productCount: 1, buyRequestCount: 1 })])
                const productsOnly = await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'region', showBuyRequests: 'false' })
                expect(productsOnly.body.total).toBe(2)
                expect(productsOnly.body.groups.every((group: { buyRequestCount: number }) => group.buyRequestCount === 0)).toBe(true)
                const pickup = await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'region', deliveryMethod: 'SELF_PICKUP' })
                expect(pickup.body.total).toBe(4)
                const postal = await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'region', deliveryMethod: 'POSTAL_DELIVERY' })
                expect(postal.body).toMatchObject({ markers: [], groups: [], total: 0 })
                const target = markers.body.markers.find((item: { id: string }) => item.id === rivneRequest.body.buyRequest.id)
                const boundaryViewport = { south: target.latitude - 0.0000001, north: target.latitude + 0.0000001, west: target.longitude - 0.0000001, east: target.longitude + 0.0000001, region: 'Рівненська область' }
                const boundaryGroups = await guest.get('/api/map/markers').query({ ...geoQuery, ...boundaryViewport, geoLevel: 'region' })
                const boundaryMarkers = await guest.get('/api/map/markers').query({ ...geoQuery, ...boundaryViewport })
                expect(boundaryGroups.body.total).toBe(boundaryMarkers.body.markers.length)
                expect(boundaryGroups.body.total).toBe(1)
                expect(boundaryMarkers.body.markers.map((item: { id: string }) => item.id)).toEqual([rivneRequest.body.buyRequest.id])
                const empty = await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'region', q: `absent-${suffix}` })
                expect(empty.body).toMatchObject({ markers: [], groups: [], total: 0 })
                expect((await guest.get('/api/map/markers').query({ ...geoQuery, geoLevel: 'invalid' })).status).toBe(400)
            } finally {
                await pool.query('DELETE FROM users WHERE username_normalized IN ($1, $2)', [sellerPayload.username.toLowerCase(), buyerPayload.username.toLowerCase()])
            }
        }, 120000)
    })
} else {
    describe.skip('region filtering HTTP integration (requires DATABASE_URL)', () => { })
}
