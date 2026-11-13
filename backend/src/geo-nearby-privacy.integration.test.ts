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
                const owner = (await pool.query('SELECT id FROM users WHERE username_normalized = $1', [username])).rows[0].id
                const category = (await pool.query('SELECT id FROM categories WHERE is_active LIMIT 1')).rows[0].id
                const product = await pool.query("INSERT INTO products (owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,latitude,longitude,status,map_location_mode) VALUES ($1,$2,'Geo privacy product',1,'piece',1,'UAH','pickup','Рівне',50.6249,26.2549,'active','approximate') RETURNING id", [owner, category])
                const buy = await pool.query("INSERT INTO buy_requests (buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,latitude,longitude,map_location_mode) VALUES ($1,$2,'Geo privacy request',1,'piece','UAH','Рівне',50.6249,26.2549,'approximate') RETURNING id", [owner, category])
                const ids = [product.rows[0].id, buy.rows[0].id].sort()
                const query = async (latitude: number, longitude: number) => request(app).get('/api/map/markers').query({ latitude, longitude, radiusKm: 0.2, nearby: true })
                const atPublic = await query(50.62, 26.25)
                expect(atPublic.status).toBe(200)
                expect(atPublic.body.markers.map((marker: { id: string }) => marker.id).sort()).toEqual(ids)
                expect(atPublic.body.markers.every((marker: { latitude: number; longitude: number }) => marker.latitude === 50.62 && marker.longitude === 26.25)).toBe(true)
                const atPrivate = await query(50.6249, 26.2549)
                expect(atPrivate.status).toBe(200)
                expect(atPrivate.body.markers).toEqual([])
            } finally {
                await pool.query('DELETE FROM users WHERE username_normalized = $1', [username])
            }
        }, 60000)
    })
} else {
    describe.skip('nearby public position (requires DATABASE_URL)', () => {})
}
