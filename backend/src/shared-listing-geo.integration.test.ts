import { describe, expect, it } from 'vitest'
import request from 'supertest'

if (process.env.DATABASE_URL) {
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')

    describe('explicit public listing locations', () => {
        it('publishes only the chosen point across 200 API listings', async () => {
            const app = createApp()
            const owner = request.agent(app)
            const other = request.agent(app)
            const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`
            const names = [`geo_shared_${suffix}`, `geo_other_${suffix}`]
            const ids: string[] = []
            const point = { latitude: 50.6205, longitude: 26.2526 }
            const settlementCode = 'UA56060470010041018'
            try {
                for (const [index, agent] of [owner, other].entries()) {
                    const result = await agent.post('/api/auth/register').send({ username: names[index], email: `${names[index]}@example.com`, countryCode: 'UA', phone: `+380${index ? '67' : '50'}${suffix.slice(-7)}`, password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })
                    expect(result.status).toBe(201)
                    ids.push(result.body.user.id)
                }
                const categoryId = (await owner.get('/api/categories')).body.categories.find((item: { code: string }) => item.code === 'grains').id
                const listingIds: string[] = []
                for (let index = 0; index < 100; index++) {
                    const privatePoint = { latitude: 50.6199 + (index % 9 - 4) * 0.000001, longitude: 26.2516 + (Math.floor(index / 9) % 9 - 4) * 0.000001 }
                    const product = await owner.post('/api/products').send({ categoryId, title: `Geo shared product ${suffix} ${index}`, description: '', quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode, ...privatePoint, publicLocation: { ...point, settlementCode }, mapLocationMode: 'pin', status: 'active' })
                    expect(product.status, JSON.stringify(product.body)).toBe(201)
                    listingIds.push(product.body.product.id)
                    const buy = await owner.post('/api/buy-requests').send({ categoryId, title: `Geo shared request ${suffix} ${index}`, description: '', quantity: 1, unit: 'kg', currency: 'UAH', geoArea: 'Рівне', settlementCode, countryCode: 'UA', ...privatePoint, publicLocation: { ...point, settlementCode }, mapLocationMode: 'pin' })
                    expect(buy.status, JSON.stringify(buy.body)).toBe(201)
                    listingIds.push(buy.body.buyRequest.id)
                }
                const nearby = await request(app).get('/api/map/markers').query({ ...point, radiusKm: 1, nearby: true })
                expect(nearby.status).toBe(200)
                const markers = nearby.body.markers.filter((item: { id: string }) => listingIds.includes(item.id))
                expect(markers).toHaveLength(200)
                expect(new Set(markers.map((item: { latitude: number; longitude: number }) => `${item.latitude},${item.longitude}`)).size).toBe(1)
                const publicPoint = { latitude: markers[0].latitude, longitude: markers[0].longitude }
                expect(markers.every((item: { approximate: boolean; distanceBand: string }) => item.approximate && item.distanceBand === markers[0].distanceBand)).toBe(true)
                const shiftedSearch = await request(app).get('/api/map/markers').query({ latitude: 50.6202, longitude: 26.2516, radiusKm: 1, nearby: true })
                expect(shiftedSearch.status).toBe(200)
                const shiftedIds = shiftedSearch.body.markers.filter((item: { id: string }) => listingIds.includes(item.id)).map((item: { id: string }) => item.id)
                expect(shiftedIds).toEqual(markers.map((item: { id: string }) => item.id))
                for (const [path, id] of [['products', listingIds[0]], ['buy-requests', listingIds[1]]] as const) {
                    const detail = await request(app).get(`/api/${path}/${id}`)
                    expect(detail.status).toBe(200)
                    expect(detail.body[path === 'products' ? 'product' : 'buyRequest'].coordinates).toEqual(publicPoint)
                }
                expect(publicPoint).toEqual(point)
                // Identical samples have the same mean, so averaging adds no precision.
                const mean = { latitude: markers.reduce((sum: number, item: { latitude: number }) => sum + item.latitude, 0) / markers.length, longitude: markers.reduce((sum: number, item: { longitude: number }) => sum + item.longitude, 0) / markers.length }
                expect(mean.latitude).toBeCloseTo(publicPoint.latitude, 10)
                expect(mean.longitude).toBeCloseTo(publicPoint.longitude, 10)

                const productId = listingIds[0]
                expect((await owner.patch(`/api/products/${productId}`).send({ showExactLocation: true })).status).toBe(200)
                expect((await request(app).get(`/api/products/${productId}`)).body.product.coordinates).toEqual(point)
                expect((await owner.patch(`/api/products/${productId}`).send({ showExactLocation: false, title: `Geo renamed ${suffix}` })).status).toBe(200)
                expect((await request(app).get(`/api/products/${productId}`)).body.product.coordinates).toEqual(publicPoint)
                const alternateCategory = (await pool.query('SELECT id FROM categories WHERE is_active AND id <> $1 LIMIT 1', [categoryId])).rows[0].id
                expect((await owner.patch(`/api/products/${productId}`).send({ categoryId: alternateCategory, description: 'Оновлений опис' })).status).toBe(200)
                expect((await request(app).get(`/api/products/${productId}`)).body.product.coordinates).toEqual(publicPoint)
                expect((await owner.patch(`/api/products/${productId}`).send({ latitude: 50.6204, longitude: 26.2516 })).status).toBe(200)
                expect((await request(app).get(`/api/products/${productId}`)).body.product.coordinates).toEqual(publicPoint)
                expect((await owner.patch(`/api/products/${productId}`).send(point)).status).toBe(200)
                expect((await request(app).get(`/api/products/${productId}`)).body.product.coordinates).toEqual(publicPoint)
                const another = await owner.post('/api/products').send({ categoryId, title: `Geo again ${suffix}`, quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode, ...point, publicLocation: { ...point, settlementCode }, status: 'active' })
                expect(another.status).toBe(201)
                expect((await request(app).get(`/api/products/${another.body.product.id}`)).body.product.coordinates).toEqual(publicPoint)
                const foreign = await other.post('/api/products').send({ categoryId, title: `Geo foreign ${suffix}`, quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode, ...point, publicLocation: { ...point, settlementCode }, status: 'active' })
                expect(foreign.status).toBe(201)
                expect((await request(app).get(`/api/products/${foreign.body.product.id}`)).body.product.coordinates).toEqual(publicPoint)

                expect(Number((await pool.query('SELECT count(*) FROM owner_public_locations WHERE owner_id=$1', [ids[0]])).rows[0].count)).toBe(0)
            } finally {
                await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids])
            }
        }, 300000)
    })
} else {
    describe.skip('shared public listing locations (requires DATABASE_URL)', () => {})
}
