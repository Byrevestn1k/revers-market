import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'

if (process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).pathname === '/step36_redesign_qa') {
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')
    describe('explicit public landmarks', () => {
        it('rejects a point outside the confirmed settlement', async () => {
            const { verifyPublicLocation } = await import('./public-location.js')
            expect(await verifyPublicLocation({ latitude: 50.5206, longitude: 26.2425, settlementCode: 'UA56060470010041018' })).toBe('conflict')
        }, 30000)
        it.skip('supports an international public city in the HTTP API', async () => {
            const app = createApp(), owner = request.agent(app), suffix = String(Date.now())
            const username = `foreign_${suffix}`
            try {
                expect((await owner.post('/api/auth/register').send({ username, email: `${username}@example.com`, countryCode: 'UA', phone: '+38050' + suffix.slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })).status).toBe(201)
                const buyer = (await pool.query('SELECT id FROM users WHERE username_normalized=$1', [username])).rows[0].id
                const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
                const listing = (await pool.query("INSERT INTO buy_requests (buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,country_code) VALUES($1,$2,'International landmark',1,'kg','UAH','Варшава','PL') RETURNING id", [buyer, category])).rows[0].id
                const response = await owner.patch(`/api/buy-requests/${listing}`).send({ publicLocation: { latitude: 52.2297, longitude: 21.0122, settlementCode: 'osm:relation:336075', settlementName: 'Варшава', region: 'Мазовецьке воєводство', countryCode: 'PL' } })
                expect(response.status, JSON.stringify(response.body)).toBe(200)
                const guest = (await request(app).get(`/api/buy-requests/${listing}`)).body.buyRequest
                expect(guest.countryCode).toBe('PL')
                expect(guest.settlement.code).toBe('osm:relation:336075')
            } finally { await pool.query('DELETE FROM users WHERE username_normalized=$1', [username]) }
        }, 60000)
        it('requires confirmation before moving legacy delivery to the public landmark', async () => {
            const app = createApp()
            const owner = request.agent(app)
            const suffix = String(Date.now())
            const buyerName = `city_buyer_${suffix}`
            const sellerName = `city_seller_${suffix}`
            try {
                expect((await owner.post('/api/auth/register').send({ username: buyerName, email: `${buyerName}@example.com`, countryCode: 'UA', phone: '+38050' + suffix.slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })).status).toBe(201)
                const buyer = (await pool.query('SELECT id FROM users WHERE username_normalized=$1', [buyerName])).rows[0].id
                const seller = (await pool.query("INSERT INTO users(username,username_normalized,country_code,phone) VALUES($1,$1,'UA',$2) RETURNING id", [sellerName, '+38067' + suffix.slice(-7)])).rows[0].id
                const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
                const code = 'UA56060470010041018'
                const buyerOptions = [{ method: 'SELF_PICKUP', radiusKm: 5, place: { settlementCode: code, region: 'Рівненська область', publicPoint: { latitude: 50.6199, longitude: 26.2516 }, precision: 'exact' } }]
                const sellerOptions = [{ method: 'SELF_PICKUP', place: { settlementCode: code, region: 'Рівненська область', publicPoint: { latitude: 50.62, longitude: 26.25 } } }]
                const legacyOptions = [...buyerOptions, { method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }]
                const removalRequest = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,delivery_options,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) VALUES($1,$2,'Legacy request removal',1,'kg','UAH','Рівне',$3,ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,$4,'Рівне','owner') RETURNING id", [buyer, category, JSON.stringify(legacyOptions), code])).rows[0].id
                const removalPoint = { latitude: 50.6199, longitude: 26.2516, settlementCode: code, confirmCity: true }
                const postal = [{ method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }]
                expect((await owner.patch(`/api/buy-requests/${removalRequest}`).send({ deliveryOptions: postal, publicLocation: removalPoint })).status).toBe(400)
                const removed = await owner.patch(`/api/buy-requests/${removalRequest}`).send({ deliveryOptions: postal, publicLocation: removalPoint, confirmListingPoint: true })
                expect(removed.status, JSON.stringify(removed.body)).toBe(200)
                expect((await pool.query('SELECT delivery_location_archive FROM buy_requests WHERE id=$1', [removalRequest])).rows[0].delivery_location_archive).toEqual(buyerOptions)
                const enabled = await owner.patch(`/api/buy-requests/${removalRequest}`).send({ deliveryOptions: [...postal, { method: 'SELF_PICKUP', radiusKm: 10, useListingPoint: true }] })
                expect(enabled.status, JSON.stringify(enabled.body)).toBe(200)
                const restored = (await pool.query('SELECT delivery_options,delivery_location_archive FROM buy_requests WHERE id=$1', [removalRequest])).rows[0]
                expect(restored.delivery_options.find((option: {method:string}) => option.method === 'SELF_PICKUP').place).toBeUndefined()
                expect(restored.delivery_location_archive).toEqual(buyerOptions)
                expect(JSON.stringify((await request(app).get(`/api/buy-requests/${removalRequest}`)).body.buyRequest)).not.toContain('delivery_location_archive')
                const listing = (await pool.query("INSERT INTO buy_requests (buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,latitude,longitude,settlement_code,delivery_options,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) VALUES ($1,$2,'Delivery isolation test',1,'kg','UAH','Рівне',50.6199,26.2516,$3,$4,ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,$3,'Рівне','polygon') RETURNING id", [buyer, category, code, JSON.stringify(buyerOptions)])).rows[0].id
                expect((await owner.patch(`/api/buy-requests/${listing}`).send({ deliveryOptions: [{ ...buyerOptions[0], radiusKm: 10 }] })).status).toBe(400)
                expect((await owner.patch(`/api/buy-requests/${listing}`).send({ deliveryOptions: [{ ...buyerOptions[0], place: { ...buyerOptions[0].place, publicPoint: { latitude: 50.6201, longitude: 26.2516 } } }] })).status).toBe(400)
                expect((await pool.query('SELECT delivery_options FROM buy_requests WHERE id=$1', [listing])).rows[0].delivery_options).toEqual(buyerOptions)

                await pool.query("INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery,delivery_options) VALUES($1,$2,1,'kg',10,'UAH','pickup',$3)", [listing, seller, JSON.stringify(sellerOptions)])
                const offers = async () => (await owner.get(`/api/buy-requests/${listing}/offers`)).body.offers[0]
                const before = await offers()
                expect(before.deliveryCompatibility.status).toBe('EXACT_MATCH')
                const publicLocation = { latitude: 50.5206, longitude: 26.2425, settlementCode: 'UA56060250010051586' }
                const transitionOptions = buyerOptions.map(option => ({ ...option, useListingPoint: true }))
                expect((await owner.patch(`/api/buy-requests/${listing}`).send({ minPrice: 1 })).status).toBe(200)
                const oldTerms = (await pool.query('SELECT delivery_options FROM buy_requests WHERE id=$1', [listing])).rows[0].delivery_options
                expect(oldTerms).toEqual(buyerOptions)
                const outsider = request.agent(app)
                const outsiderName = `city_outsider_${suffix}`
                expect((await outsider.post('/api/auth/register').send({ username: outsiderName, email: `${outsiderName}@example.com`, countryCode: 'UA', phone: '+38068' + suffix.slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })).status).toBe(201)
                expect((await outsider.patch(`/api/buy-requests/${listing}`).send({ publicLocation, deliveryOptions: transitionOptions, confirmListingPoint: true })).status).toBe(404)
                expect((await owner.patch(`/api/buy-requests/${listing}`).send({ publicLocation, deliveryOptions: transitionOptions })).status).toBe(400)
                const move = await owner.patch(`/api/buy-requests/${listing}`).send({ publicLocation, deliveryOptions: transitionOptions, confirmListingPoint: true })
                expect(move.status, JSON.stringify(move.body)).toBe(200)
                for (const agent of [request(app), owner, outsider]) {
                    const dto = (await agent.get(`/api/buy-requests/${listing}`)).body.buyRequest
                    expect(dto.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                }
                expect((await pool.query('SELECT delivery_options FROM buy_requests WHERE id=$1', [listing])).rows[0].delivery_options).toEqual(transitionOptions)
                const requestMarkers = (await request(app).get('/api/map/markers').query({ latitude: 50.5206, longitude: 26.2425, radiusKm: 5, nearby: true })).body.markers
                const requestMarker = requestMarkers.find((item: { id: string }) => item.id === listing)
                expect(requestMarker).toBeDefined()
                expect(requestMarker.deliveryOptions[0].place?.publicPoint).toBeUndefined()

                const list = (await request(app).get('/api/buy-requests').query({ buyerUsername: buyerName })).body.buyRequests
                const listItem = list.find((item: { id: string }) => item.id === listing)
                expect(listItem).toBeDefined()
                expect(listItem.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                await pool.query("INSERT INTO notifications(user_id,type,title,context,buy_request_id) VALUES($1,'system','QA privacy','selling',$2)", [buyer, listing])
                const notifications = (await owner.get('/api/notifications')).body.notifications
                const preview = notifications.find((item: { buyRequestId: string }) => item.buyRequestId === listing)?.buyRequestPreview
                expect(preview).toBeDefined()
                expect(preview.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                const after = await offers()
                expect(after.request.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                expect(after.deliveryOptions).toEqual(before.deliveryOptions)
                expect(after.deliveryCompatibility.status).toBe('NO_MATCH')
                expect((await owner.patch(`/api/buy-requests/${listing}`).send({ minPrice: 2 })).status).toBe(200)
                expect((await owner.patch(`/api/buy-requests/${listing}`).send({ deliveryOptions: buyerOptions })).status).toBe(400)
                expect((await pool.query('SELECT latitude::float8, longitude::float8 FROM buy_requests WHERE id=$1', [listing])).rows[0]).toEqual({ latitude: 50.6199, longitude: 26.2516 })
            } finally {
                await pool.query('DELETE FROM users WHERE username_normalized=ANY($1::text[])', [[buyerName, sellerName, `city_outsider_${suffix}`]])
            }
        }, 60000)
        it('uses the product point after a confirmed transition without changing the historical deal', async () => {
            const app = createApp(), sellerAgent = request.agent(app), buyerAgent = request.agent(app), outsider = request.agent(app)
            const suffix = String(Date.now()), names = [`prod_s_${suffix}`, `prod_b_${suffix}`, `prod_x_${suffix}`]
            try {
                for (const [index, agent] of [sellerAgent, buyerAgent, outsider].entries()) {
                    const response = await agent.post('/api/auth/register').send({ username: names[index], email: `${names[index]}@example.com`, countryCode: 'UA', phone: `+380${['50','67','68'][index]}${suffix.slice(-7)}`, password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })
                    expect(response.status).toBe(201)
                }
                const users = await pool.query('SELECT id,username FROM users WHERE username_normalized=ANY($1::text[])', [names])
                const id = (name: string) => users.rows.find(row => row.username === name).id
                const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
                const rivne = 'UA56060470010041018', zdol = 'UA56060250010051586'
                const oldPlace = { settlementCode: zdol, region: 'Рівненська область', publicPoint: { latitude: 50.5206, longitude: 26.2425 }, precision: 'exact', confirmCity: true }
                const productOptions = [{ method: 'SELLER_DELIVERY', radiusKm: 5, place: oldPlace }]
                const buyerOptions = [{ method: 'SELLER_DELIVERY', useListingPoint: true }]
                const product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,latitude,longitude,status,delivery_options,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) VALUES($1,$2,'Legacy delivery product',5,'kg',10,'UAH','seller_delivery','Здолбунів',50.5206,26.2425,'active',$3,ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,$4,'Рівне','owner') RETURNING id", [id(names[0]),category,JSON.stringify(productOptions),rivne])).rows[0].id
                const legacyPickup = [{ method: 'SELF_PICKUP', place: oldPlace }, { method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] }]
                const removalProduct = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status,delivery_options,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) VALUES($1,$2,'Legacy removal test',1,'kg',10,'UAH','pickup','Рівне','active',$3,ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,$4,'Рівне','owner') RETURNING id", [id(names[0]),category,JSON.stringify(legacyPickup),rivne])).rows[0].id
                const removalPoint = { latitude: 50.6199, longitude: 26.2516, settlementCode: rivne, confirmCity: true }
                const postalOnly = [legacyPickup[1]]
                expect((await sellerAgent.patch(`/api/products/${removalProduct}`).send({ deliveryMode: 'carrier', deliveryOptions: postalOnly, publicLocation: removalPoint })).status).toBe(400)
                const remove = await sellerAgent.patch(`/api/products/${removalProduct}`).send({ deliveryMode: 'carrier', deliveryOptions: postalOnly, publicLocation: removalPoint, confirmListingPoint: true })
                expect(remove.status, JSON.stringify(remove.body)).toBe(200)
                expect((await pool.query('SELECT delivery_location_archive FROM products WHERE id=$1', [removalProduct])).rows[0].delivery_location_archive).toEqual([legacyPickup[0]])
                const restore = await sellerAgent.patch(`/api/products/${removalProduct}`).send({ deliveryMode: 'pickup', deliveryOptions: [...postalOnly, { method: 'SELF_PICKUP', useListingPoint: true }] })
                expect(restore.status, JSON.stringify(restore.body)).toBe(200)
                const restored = (await pool.query('SELECT delivery_options,delivery_location_archive FROM products WHERE id=$1', [removalProduct])).rows[0]
                expect(restored.delivery_options.find((option: {method:string}) => option.method === 'SELF_PICKUP').place).toBeUndefined()
                expect(restored.delivery_location_archive).toEqual([legacyPickup[0]])
                const listing = (await pool.query("INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,delivery_options,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) VALUES($1,$2,'Product matching request',1,'kg','UAH','Рівне',$3,ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,$4,'Рівне','owner') RETURNING id",[id(names[1]),category,JSON.stringify(buyerOptions),rivne])).rows[0].id
                const offer = (await pool.query("INSERT INTO offers(buy_request_id,seller_id,product_id,offered_quantity,unit,unit_price,currency,delivery,delivery_options) VALUES($1,$2,$3,1,'kg',10,'UAH','delivery',$4) RETURNING id",[listing,id(names[0]),product,JSON.stringify(productOptions)])).rows[0].id
                const order = (await pool.query("INSERT INTO orders(buy_request_id,buyer_id,seller_id,offer_id,currency,subtotal,conditions_snapshot) VALUES($1,$2,$3,$4,'UAH',10,$5) RETURNING id",[listing,id(names[1]),id(names[0]),offer,JSON.stringify({ delivery: productOptions })])).rows[0].id
                const beforeDeal = (await pool.query('SELECT to_jsonb(o) AS value FROM orders o WHERE id=$1',[order])).rows[0].value
                const compatibility = async () => (await buyerAgent.get(`/api/buy-requests/${listing}/offers`)).body.offers[0].deliveryCompatibility.status
                expect(await compatibility()).toBe('NO_MATCH')
                expect((await sellerAgent.patch(`/api/products/${product}`).send({ price: 11 })).status).toBe(200)
                expect(await compatibility()).toBe('NO_MATCH')
                const publicLocation = { latitude: 50.6200, longitude: 26.2516, settlementCode: rivne, confirmCity: true }
                const newOptions = productOptions.map(option => ({ ...option, useListingPoint: true }))
                expect((await sellerAgent.patch(`/api/products/${product}`).send({ publicLocation, deliveryOptions: newOptions })).status).toBe(400)
                expect((await outsider.patch(`/api/products/${product}`).send({ publicLocation, deliveryOptions: newOptions, confirmListingPoint: true })).status).toBe(404)
                const transition = await sellerAgent.patch(`/api/products/${product}`).send({ publicLocation, deliveryOptions: newOptions, confirmListingPoint: true })
                expect(transition.status, JSON.stringify(transition.body)).toBe(200)
                expect(await compatibility()).toBe('EXACT_MATCH')
                const productMarkers = (await request(app).get('/api/map/markers').query({ latitude: 50.6200, longitude: 26.2516, radiusKm: 5, nearby: true })).body.markers
                const productMarker = productMarkers.find((item: { id: string }) => item.id === product)
                expect(productMarker).toBeDefined()
                expect(productMarker.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                const productList = (await request(app).get('/api/products').query({ ownerUsername: names[0] })).body.products
                const publicListItem = productList.find((item: { id: string }) => item.id === product)
                expect(publicListItem).toBeDefined()
                expect(publicListItem.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                for (const agent of [request(app), sellerAgent, outsider]) {
                    const productDto = (await agent.get(`/api/products/${product}`)).body.product
                    expect(productDto.deliveryOptions[0].place?.publicPoint).toBeUndefined()
                }
                expect((await sellerAgent.patch(`/api/products/${product}`).send({ price: 12 })).status).toBe(200)
                expect(await compatibility()).toBe('EXACT_MATCH')
                const newOffer = (await pool.query("INSERT INTO offers(buy_request_id,seller_id,product_id,offered_quantity,unit,unit_price,currency,delivery,delivery_options) VALUES($1,$2,$3,1,'kg',12,'UAH','delivery',$4) RETURNING id",[listing,id(names[0]),product,JSON.stringify(newOptions)])).rows[0].id
                const offerList = (await buyerAgent.get(`/api/buy-requests/${listing}/offers`)).body.offers
                expect(offerList.find((item: { id: string }) => item.id === offer).deliveryOptions[0].place?.publicPoint).toBeUndefined()
                expect(offerList.find((item: { id: string }) => item.id === newOffer).deliveryCompatibility.status).toBe('EXACT_MATCH')
                const stored = (await pool.query('SELECT latitude::float8,longitude::float8,delivery_options FROM products WHERE id=$1',[product])).rows[0]
                expect(stored).toEqual({ latitude: 50.5206, longitude: 26.2425, delivery_options: newOptions })
                const postal = [{ method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] }]
                await pool.query("UPDATE buy_requests SET public_location=ST_SetSRID(ST_MakePoint(26.2425,50.5206),4326)::geography, public_settlement_code=$2 WHERE id=$1", [listing, zdol])
                expect(await compatibility()).toBe('NO_MATCH')
                const disable = await sellerAgent.patch(`/api/products/${product}`).send({ deliveryMode: 'carrier', deliveryOptions: postal })
                expect(disable.status, JSON.stringify(disable.body)).toBe(200)
                expect(await compatibility()).toBe('NO_MATCH')
                const archived = (await pool.query('SELECT delivery_location_archive FROM products WHERE id=$1', [product])).rows[0].delivery_location_archive
                expect(archived).toEqual(newOptions)
                const reenable = await sellerAgent.patch(`/api/products/${product}`).send({ deliveryMode: 'seller_delivery', deliveryOptions: [{ method: 'SELLER_DELIVERY', radiusKm: 5, useListingPoint: true }] })
                expect(reenable.status, JSON.stringify(reenable.body)).toBe(200)
                expect(await compatibility()).toBe('NO_MATCH')
                const afterArchive = (await pool.query('SELECT delivery_location_archive, delivery_options FROM products WHERE id=$1', [product])).rows[0]
                expect(afterArchive.delivery_location_archive).toEqual(archived)
                expect(afterArchive.delivery_options[0].place).toBeUndefined()
                const publicProduct = (await request(app).get(`/api/products/${product}`)).body.product
                expect(JSON.stringify(publicProduct)).not.toContain('delivery_location_archive')
                expect(JSON.stringify(publicProduct)).not.toContain('50.5206')
                expect((await pool.query('SELECT to_jsonb(o) AS value FROM orders o WHERE id=$1',[order])).rows[0].value).toEqual(beforeDeal)
                expect((await pool.query('SELECT count(*)::int AS count FROM orders WHERE buy_request_id=$1',[listing])).rows[0].count).toBe(1)
                await pool.query('DELETE FROM orders WHERE id=$1',[order])
            } finally { await pool.query('DELETE FROM orders WHERE seller_id IN (SELECT id FROM users WHERE username_normalized=ANY($1::text[]))',[names]); await pool.query('DELETE FROM users WHERE username_normalized=ANY($1::text[])',[names]) }
        }, 60000)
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
                expect((await request(app).get(productUrl)).body.product.coordinates).toEqual(landmark)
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
                expect((await request(app).get(productUrl)).body.product.settlementConfirmation).toBe('reverse')
                expect((await request(app).get(buyUrl)).body.buyRequest.settlementConfirmation).toBe('reverse')
                const productSearch = async (code: string) => (await request(app).get('/api/products').query({ settlementCode: code })).body.products.map((item: { id: string }) => item.id)
                const requestSearch = async (code: string) => (await request(app).get('/api/buy-requests').query({ settlementCode: code })).body.buyRequests.map((item: { id: string }) => item.id)
                expect(await productSearch(zdolbuniv.settlementCode)).toContain(product)
                expect(await productSearch(rivneCode)).not.toContain(product)
                expect(await requestSearch(zdolbuniv.settlementCode)).toContain(buy)
                expect(await requestSearch(rivneCode)).not.toContain(buy)
                const cityMarkers = await request(app).get('/api/map/markers').query({ latitude: zdolbuniv.latitude, longitude: zdolbuniv.longitude, radiusKm: 1, nearby: true, geoSettlementCode: zdolbuniv.settlementCode })
                expect(cityMarkers.body.markers.map((item: { id: string }) => item.id)).toEqual(expect.arrayContaining([product, buy]))
                const contradiction = await agent.patch(productUrl).send({ publicLocation: { ...zdolbuniv, settlementCode: rivneCode } })
                expect(contradiction.status).toBe(400)
                expect(contradiction.body.fields).toContain('publicLocationConflict')
                const offline = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
                try {
                    const unavailable = await agent.patch(productUrl).send({ publicLocation: zdolbuniv })
                    expect(unavailable.status).toBe(400)
                    expect(unavailable.body.fields).toContain('publicLocation')
                    expect((await agent.patch(productUrl).send({ publicLocation: { ...zdolbuniv, confirmCity: true } })).status).toBe(200)
                    expect((await request(app).get(productUrl)).body.product.settlementConfirmation).toBe('owner')
                    expect((await agent.patch(productUrl).send({ publicLocation: { ...zdolbuniv, settlementCode: rivneCode, confirmCity: true } })).status).toBe(400)
                } finally { offline.mockRestore() }
                expect((await agent.patch(buyUrl).send({ publicLocation: null })).status).toBe(200)
                expect((await request(app).get(buyUrl)).body.buyRequest.coordinates).toBeNull()
            } finally {
                await pool.query('DELETE FROM users WHERE username_normalized=ANY($1::text[])', [[name, `${name}_seller`]])
            }
        }, 60000)
    })
} else describe.skip('explicit public landmarks (requires isolated step36_redesign_qa database)', () => {})
