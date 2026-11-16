import { describe, expect, it } from 'vitest'
import request from 'supertest'

if (process.env.DATABASE_URL) {
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')
    describe('nearby public position', () => {
        it('uses the displayed approximate position for both listing types', async () => {
            const app = createApp()
            const agent = request.agent(app)
            const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`
            const username = `geo_${suffix}`
            try {
                const registered = await agent.post('/api/auth/register').send({ username, email: `${username}@example.com`, countryCode: 'UA', phone: '+38050' + suffix.slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })
                expect(registered.status).toBe(201)
                const other = request.agent(app)
                const otherName = `other_${suffix}`
                expect((await other.post('/api/auth/register').send({ username: otherName, email: `${otherName}@example.com`, countryCode: 'UA', phone: '+38067' + suffix.slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })).status).toBe(201)
                const owner = (await pool.query('SELECT id FROM users WHERE username_normalized = $1', [username])).rows[0].id
                const category = (await pool.query('SELECT id FROM categories WHERE is_active LIMIT 1')).rows[0].id
                const product = await pool.query("INSERT INTO products (owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,latitude,longitude,status,map_location_mode) VALUES ($1,$2,'Geo privacy product',1,'piece',1,'UAH','pickup','Рівне',50.6249,26.2549,'active','pin') RETURNING id", [owner, category])
                const buy = await pool.query("INSERT INTO buy_requests (buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,latitude,longitude,map_location_mode) VALUES ($1,$2,'Geo privacy request',1,'piece','UAH','Рівне',50.6249,26.2549,'pin') RETURNING id", [owner, category])
                await pool.query("UPDATE users SET map_location_mode = 'pin', public_latitude = 50.6249, public_longitude = 26.2549 WHERE id = $1", [owner])
                await pool.query("UPDATE products SET public_settlement_code='UA56060470010041018', public_settlement_name='Рівне', public_settlement_confirmation='polygon', public_location=ST_SetSRID(ST_MakePoint(26.256,50.626),4326)::geography WHERE id=$1", [product.rows[0].id])
                await pool.query("UPDATE buy_requests SET public_settlement_code='UA56060470010041018', public_settlement_name='Рівне', public_settlement_confirmation='polygon', public_location=ST_SetSRID(ST_MakePoint(26.256,50.626),4326)::geography WHERE id=$1", [buy.rows[0].id])
                const ids = [product.rows[0].id, buy.rows[0].id].sort()
                const getPoints = async () => (await request(app).get('/api/map/markers').query({ latitude: 50.6249, longitude: 26.2549, radiusKm: 1, nearby: true })).body.markers.filter((item: { id: string }) => ids.includes(item.id))
                const markers = await getPoints()
                expect(markers.map((marker: { id: string }) => marker.id).sort()).toEqual(ids)
                expect(markers.every((marker: { latitude: number; longitude: number; approximate: boolean }) => marker.approximate && (marker.latitude !== 50.6249 || marker.longitude !== 26.2549))).toBe(true)
                expect(await getPoints()).toEqual(markers)
                const publicProduct = (await request(app).get(`/api/products/${product.rows[0].id}`)).body.product
                const publicRequest = (await request(app).get(`/api/buy-requests/${buy.rows[0].id}`)).body.buyRequest
                expect((await other.get(`/api/products/${product.rows[0].id}`)).body.product.coordinates).toEqual(publicProduct.coordinates)
                expect((await other.get(`/api/buy-requests/${buy.rows[0].id}`)).body.buyRequest.coordinates).toEqual(publicRequest.coordinates)
                for (const [listing, id] of [[publicProduct, product.rows[0].id], [publicRequest, buy.rows[0].id]] as const) {
                    const marker = markers.find((item: { id: string }) => item.id === id)
                    expect(listing.coordinates).toEqual({ latitude: marker.latitude, longitude: marker.longitude })
                    expect(listing.showExactLocation).toBe(false)
                }
                expect((await agent.patch(`/api/products/${product.rows[0].id}`).send({ showExactLocation: true })).status).toBe(200)
                expect((await request(app).get(`/api/products/${product.rows[0].id}`)).body.product.coordinates).toEqual({ latitude: 50.626, longitude: 26.256 })
                expect((await agent.patch(`/api/products/${product.rows[0].id}`).send({ showExactLocation: false })).status).toBe(200)
                expect((await request(app).get(`/api/products/${product.rows[0].id}`)).body.product.coordinates).toEqual(publicProduct.coordinates)
                expect((await agent.patch(`/api/buy-requests/${buy.rows[0].id}`).send({ showExactLocation: true })).status).toBe(200)
                expect((await request(app).get(`/api/buy-requests/${buy.rows[0].id}`)).body.buyRequest.coordinates).toEqual({ latitude: 50.626, longitude: 26.256 })
                expect((await agent.patch(`/api/buy-requests/${buy.rows[0].id}`).send({ showExactLocation: false })).status).toBe(200)
                expect((await request(app).get(`/api/buy-requests/${buy.rows[0].id}`)).body.buyRequest.coordinates).toEqual(publicRequest.coordinates)
                const center = async (distance: number, exact = false) => {
                    const result = await pool.query(`SELECT ST_Y(pt::geometry) AS lat, ST_X(pt::geometry) AS lon FROM (SELECT ST_Project(CASE WHEN $3 THEN public_location ELSE public_location END, $2::double precision, 0::double precision) AS pt FROM products WHERE id=$1) p`, [product.rows[0].id, distance, exact])
                    return result.rows[0]
                }
                const search = async (point: { lat: number; lon: number }) => (await request(app).get('/api/map/markers').query({ latitude: point.lat, longitude: point.lon, radiusKm: 1, nearby: true, showBuyRequests: false })).body.markers
                expect((await search(await center(950))).map((item: { id: string }) => item.id)).toContain(product.rows[0].id)
                expect((await search(await center(1150))).map((item: { id: string }) => item.id)).not.toContain(product.rows[0].id)
                await agent.patch(`/api/products/${product.rows[0].id}`).send({ showExactLocation: true })
                expect((await search(await center(1050, true))).map((item: { id: string }) => item.id)).not.toContain(product.rows[0].id)
                await agent.patch(`/api/products/${product.rows[0].id}`).send({ showExactLocation: false })
                await pool.query('UPDATE products SET latitude = 50.6259 WHERE id = $1', [product.rows[0].id])
                const moved = (await request(app).get(`/api/products/${product.rows[0].id}`)).body.product.coordinates
                expect(moved).toEqual(publicProduct.coordinates)
                expect(moved).not.toEqual({ latitude: 50.6259, longitude: 26.2549 })
                await pool.query('UPDATE products SET public_location = NULL WHERE id = $1', [product.rows[0].id])
                expect((await request(app).get(`/api/products/${product.rows[0].id}`)).body.product.coordinates).toBeNull()
                await agent.patch(`/api/buy-requests/${buy.rows[0].id}`).send({ showExactLocation: true })
                await pool.query("UPDATE buy_requests SET status = 'cancelled', closed_at = '2020-01-01' WHERE id = $1", [buy.rows[0].id])
                expect((await agent.patch(`/api/buy-requests/${buy.rows[0].id}`).send({ showExactLocation: false })).status).toBe(200)
                const closed = (await pool.query('SELECT show_exact_location, closed_at FROM buy_requests WHERE id=$1', [buy.rows[0].id])).rows[0]
                expect(closed.show_exact_location).toBe(false)
                expect(closed.closed_at.toISOString()).toBe('2020-01-01T00:00:00.000Z')

            } finally {
                await pool.query('DELETE FROM users WHERE username_normalized = ANY($1::text[])', [[username, `other_${suffix}`]])
            }
        }, 60000)
    })
} else {
    describe.skip('nearby public position (requires DATABASE_URL)', () => {})
}
