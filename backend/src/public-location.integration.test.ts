import { describe, expect, it } from 'vitest'
import request from 'supertest'

if (process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).pathname === '/step36_redesign_qa') {
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')
    describe('explicit public landmarks', () => {
        it('rejects a point outside the confirmed settlement', async () => {
            const { verifyPublicLocation } = await import('./public-location.js')
            expect(await verifyPublicLocation({ latitude: 50.5206, longitude: 26.2425, settlementCode: 'UA56060470010041018' })).toBe(false)
        }, 30000)
        it('keeps historical coordinates private and searches only confirmed public points', async () => {
            const app = createApp()
            const agent = request.agent(app)
            const name = `landmark_${Date.now()}`
            try {
                expect((await agent.post('/api/auth/register').send({ username: name, email: `${name}@example.com`, countryCode: 'UA', phone: '+38050' + String(Date.now()).slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })).status).toBe(201)
                const owner = (await pool.query('SELECT id FROM users WHERE username_normalized = $1', [name])).rows[0].id
                const category = (await pool.query('SELECT id FROM categories WHERE is_active LIMIT 1')).rows[0].id
                const product = (await pool.query("INSERT INTO products (owner_id, category_id, title, quantity, unit, price, currency, delivery_mode, geo_zone, latitude, longitude, status, map_location_mode) VALUES ($1,$2,'landmark product',1,'piece',1,'UAH','pickup','Рівне',50.6249,26.2549,'active','pin') RETURNING id", [owner, category])).rows[0].id
                const buy = (await pool.query("INSERT INTO buy_requests (buyer_id, category_id, title, requested_quantity, unit, currency, geo_area, latitude, longitude, map_location_mode) VALUES ($1,$2,'landmark request',1,'piece','UAH','Рівне',50.6249,26.2549,'pin') RETURNING id", [owner, category])).rows[0].id
                const productUrl = `/api/products/${product}`
                const buyUrl = `/api/buy-requests/${buy}`
                expect((await request(app).get(productUrl)).body.product.coordinates).toBeNull()
                expect((await request(app).get(buyUrl)).body.buyRequest.coordinates).toBeNull()
                await pool.query("UPDATE products SET public_location=ST_SetSRID(ST_MakePoint(26.2549,50.6249),4326)::geography WHERE id=$1", [product])
                expect((await request(app).get(productUrl)).body.product.coordinates).toBeNull()
                expect((await request(app).get(productUrl)).body.product.settlement).toBeNull()
                const legacyCitySearch = await request(app).get('/api/products').query({ settlementCode: 'UA56060470010041018' })
                expect(legacyCitySearch.body.products.map((item: { id: string }) => item.id)).not.toContain(product)
                const landmark = { latitude: 50.626, longitude: 26.256 }
                const createPoint = { latitude: 50.6199, longitude: 26.2516 }
                const categoryId = (await agent.get('/api/categories')).body.categories.find((item: { code: string }) => item.code === 'grains').id
                const common = { categoryId, description: '', quantity: 1, unit: 'kg', currency: 'UAH', settlementCode: 'UA56060470010041018', ...createPoint, publicLocation: { ...createPoint, settlementCode: 'UA56060470010041018' }, mapLocationMode: 'pin' }
                const createdProduct = await agent.post('/api/products').send({ ...common, title: `Landmark product ${name}`, price: 10, deliveryMode: 'pickup', geoZone: 'Рівне', status: 'active' })
                expect(createdProduct.status, JSON.stringify(createdProduct.body)).toBe(201)
                const createdRequest = await agent.post('/api/buy-requests').send({ ...common, title: `Landmark request ${name}`, geoArea: 'Рівне', countryCode: 'UA' })
                expect(createdRequest.status, JSON.stringify(createdRequest.body)).toBe(201)
                expect((await request(app).get(`/api/products/${createdProduct.body.product.id}`)).body.product.coordinates).toEqual(createPoint)
                expect((await request(app).get(`/api/buy-requests/${createdRequest.body.buyRequest.id}`)).body.buyRequest.coordinates).toEqual(createPoint)
                expect((await agent.patch(productUrl).send({ publicLocation: { ...landmark, settlementCode: 'UA56060470010041018' } })).status).toBe(200)
                expect((await agent.patch(buyUrl).send({ publicLocation: { ...landmark, settlementCode: 'UA56060470010041018' } })).status).toBe(200)
                expect((await request(app).get(productUrl)).body.product.coordinates).toEqual(landmark)
                expect((await request(app).get(buyUrl)).body.buyRequest.coordinates).toEqual(landmark)
                const markers = async (latitude: number, longitude: number, radiusKm: number) => (await request(app).get('/api/map/markers').query({ latitude, longitude, radiusKm, nearby: true })).body.markers
                expect((await markers(landmark.latitude, landmark.longitude, 1)).map((m: { id: string }) => m.id)).toEqual(expect.arrayContaining([product, buy]))
                expect((await markers(50.600, 26.2549, 1)).map((m: { id: string }) => m.id)).not.toContain(product)
                await pool.query('UPDATE products SET latitude=50.625, longitude=26.255 WHERE id=$1', [product])
                expect((await request(app).get(productUrl)).body.product.coordinates).toEqual(landmark)
                expect((await agent.patch(productUrl).send({ showExactLocation: true })).status).toBe(200)
                expect((await request(app).get(productUrl)).body.product.coordinates).toEqual(landmark)
                expect((await agent.patch(productUrl).send({ showExactLocation: false })).status).toBe(200)
                expect((await request(app).get(productUrl)).body.product.coordinates).toEqual(landmark)
                const sellerName = `${name}_seller`
                const seller = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone) VALUES($1,$1,'UA',$2) RETURNING id", [sellerName, '+38067' + String(Date.now()).slice(-7)])).rows[0].id
                await pool.query("INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery) VALUES($1,$2,1,'piece',1,'UAH','pickup')", [buy, seller])
                const beforeDelivery = (await pool.query('SELECT latitude,longitude,delivery_address,delivery_options FROM buy_requests WHERE id=$1', [buy])).rows[0]
                expect((await agent.patch(buyUrl).send({ publicLocation: { ...createPoint, settlementCode: 'UA56060470010041018' } })).status).toBe(200)
                expect((await pool.query('SELECT latitude,longitude,delivery_address,delivery_options FROM buy_requests WHERE id=$1', [buy])).rows[0]).toEqual(beforeDelivery)
                expect((await pool.query('SELECT count(*)::int AS n FROM offers WHERE buy_request_id=$1', [buy])).rows[0].n).toBe(1)
                const zdolbuniv = { latitude: 50.5206, longitude: 26.2425, settlementCode: 'UA56060250010051586' }
                const rivneCode = 'UA56060470010041018'
                const productDelivery = (await pool.query('SELECT geo_zone,settlement_code,latitude,longitude,delivery_options FROM products WHERE id=$1', [product])).rows[0]
                const productMove = await agent.patch(productUrl).send({ publicLocation: zdolbuniv })
                expect(productMove.status, JSON.stringify(productMove.body)).toBe(200)
                const buyMove = await agent.patch(buyUrl).send({ publicLocation: zdolbuniv })
                expect(buyMove.status, JSON.stringify(buyMove.body)).toBe(200)
                expect((await pool.query('SELECT geo_zone,settlement_code,latitude,longitude,delivery_options FROM products WHERE id=$1', [product])).rows[0]).toEqual(productDelivery)
                expect((await pool.query('SELECT latitude,longitude,delivery_address,delivery_options FROM buy_requests WHERE id=$1', [buy])).rows[0]).toEqual(beforeDelivery)
                expect((await request(app).get(productUrl)).body.product.settlement.code).toBe(zdolbuniv.settlementCode)
                expect((await request(app).get(buyUrl)).body.buyRequest.settlement.code).toBe(zdolbuniv.settlementCode)
                const productSearch = async (code: string) => (await request(app).get('/api/products').query({ settlementCode: code })).body.products.map((item: { id: string }) => item.id)
                const requestSearch = async (code: string) => (await request(app).get('/api/buy-requests').query({ settlementCode: code })).body.buyRequests.map((item: { id: string }) => item.id)
                expect(await productSearch(zdolbuniv.settlementCode)).toContain(product)
                expect(await productSearch(rivneCode)).not.toContain(product)
                expect(await requestSearch(zdolbuniv.settlementCode)).toContain(buy)
                expect(await requestSearch(rivneCode)).not.toContain(buy)
                const cityMarkers = await request(app).get('/api/map/markers').query({ latitude: zdolbuniv.latitude, longitude: zdolbuniv.longitude, radiusKm: 1, nearby: true, geoSettlementCode: zdolbuniv.settlementCode })
                expect(cityMarkers.body.markers.map((item: { id: string }) => item.id)).toEqual(expect.arrayContaining([product, buy]))
                expect((await agent.patch(productUrl).send({ publicLocation: { ...zdolbuniv, settlementCode: rivneCode } })).status).toBe(400)
                expect((await agent.patch(buyUrl).send({ publicLocation: null })).status).toBe(200)
                expect((await request(app).get(buyUrl)).body.buyRequest.coordinates).toBeNull()
            } finally {
                await pool.query('DELETE FROM users WHERE username_normalized=ANY($1::text[])', [[name, `${name}_seller`]])
            }
        }, 60000)
    })
} else describe.skip('explicit public landmarks (requires isolated step36_redesign_qa database)', () => {})
