import { describe, expect, it } from 'vitest'
import request from 'supertest'

if (process.env.DATABASE_URL) {
    const { pool } = await import('./db/client.js')
    const { createApp } = await import('./app.js')
    describe('profile listing filters', () => {
        it('filters the full seller inventory before pagination, including empty later pages', async () => {
            const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`
            const username = `flt_${suffix}`
            const user = await pool.query(`INSERT INTO users(username,username_normalized,country_code,phone) VALUES($1,$1,'UA',$2) RETURNING id`, [username, `+38067${suffix.slice(-7)}`])
            const userId = user.rows[0].id
            try {
                const category = await pool.query("SELECT id FROM categories WHERE code='potatoes' AND is_active")
                expect(category.rowCount).toBe(1)
                await pool.query(`INSERT INTO products(owner_id,category_id,title,description,quantity,unit,price,currency,delivery_mode,geo_zone,status,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation)
                    SELECT $1,$2,'Картопля тест ' || n,'Перевірка списку',1,'kg',n,'UAH',CASE WHEN n % 2 = 0 THEN 'pickup' ELSE 'seller_delivery' END,'Рівне','active',ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,'UA56060470010041018','Рівне','owner' FROM generate_series(1,60) n`, [userId, category.rows[0].id])
                const app = request(createApp())
                const filter = { ownerUsername: username, minPrice: '40', maxPrice: '60', deliveryMethod: 'SELF_PICKUP', geoZone: 'Рівне', limit: '5' }
                const first = await app.get('/api/products').query({ ...filter, page: 1 })
                expect(first.status).toBe(200)
                expect(first.body.pagination).toMatchObject({ total: 11, pages: 3 })
                expect(first.body.products).toHaveLength(5)
                const last = await app.get('/api/products').query({ ...filter, page: 3 })
                expect(last.status).toBe(200)
                expect(last.body.products).toHaveLength(1)
                const beyond = await app.get('/api/products').query({ ...filter, page: 4 })
                expect(beyond.status).toBe(200)
                expect(beyond.body.pagination.total).toBe(11)
                expect(beyond.body.products).toHaveLength(0)
                expect((await app.get('/api/products').query({ ownerUsername: username, minPrice: '-1' })).status).toBe(400)
                expect((await app.get('/api/products').query({ ownerUsername: username, deliveryMethod: 'UNKNOWN' })).status).toBe(400)
                const emptyRequests = await app.get('/api/buy-requests').query({ buyerUsername: username, geoZone: 'Рівне', minPrice: 10, deliveryMethod: 'SELF_PICKUP', page: 2 })
                expect(emptyRequests.status).toBe(200)
                expect(emptyRequests.body.pagination.total).toBe(0)
                expect((await app.get('/api/buy-requests').query({ buyerUsername: username, maxPrice: '-1' })).status).toBe(400)
            } finally { await pool.query('DELETE FROM users WHERE id=$1', [userId]) }
        })
    })
}
