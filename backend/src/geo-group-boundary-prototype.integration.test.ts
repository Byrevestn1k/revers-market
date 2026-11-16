import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import request from 'supertest'

// This experiment replaces a SQL function. Run it only against the explicitly
// named disposable local QA database, never against an application database.
const enabled = process.env.GEO_GROUP_BOUNDARY_PROTOTYPE === '1'
if (enabled) {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.port !== '55442' || url.pathname !== '/step36_boundary_qa') throw new Error('The boundary prototype requires the isolated local step36_boundary_qa database on port 55442')
    const { createApp } = await import('./app.js')
    const { pool } = await import('./db/client.js')

    describe('10 m spatial-group prototype boundary experiment', () => {
        it('reproduces independent public points for 200 coordinates within 0.9 m', async () => {
            const original = (await pool.query("SELECT pg_get_functiondef('owner_approximate_location(uuid,numeric,numeric)'::regprocedure) AS definition")).rows[0].definition as string
            const app = createApp()
            const owner = request.agent(app)
            const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`
            let ownerId: string | undefined
            try {
                // Prototype only: fixed private group centres, nearest eligible
                // group, per-owner transaction lock, 10 m radius, and 40–90 m
                // displacement so every member remains within 30–100 m.
                await pool.query(`CREATE OR REPLACE FUNCTION owner_approximate_location(owner uuid, lat numeric, lon numeric) RETURNS geography LANGUAGE plpgsql AS $$
                    DECLARE result geography; origin geography; displaced geography;
                    BEGIN
                      IF lat IS NULL OR lon IS NULL THEN RETURN NULL; END IF;
                      PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 36));
                      origin := ST_SetSRID(ST_MakePoint(lon::float8, lat::float8),4326)::geography;
                      SELECT x.approximate_location INTO result FROM owner_public_locations x
                       WHERE x.owner_id=owner AND ST_DWithin(ST_SetSRID(ST_MakePoint(x.longitude::float8,x.latitude::float8),4326)::geography,origin,10)
                       ORDER BY ST_Distance(ST_SetSRID(ST_MakePoint(x.longitude::float8,x.latitude::float8),4326)::geography,origin), x.latitude, x.longitude LIMIT 1;
                      IF FOUND THEN RETURN result; END IF;
                      displaced := listing_approximate_location(lat,lon);
                      result := ST_Project(origin,40+(ST_Distance(origin,displaced)-30)*50/70,ST_Azimuth(origin,displaced));
                      INSERT INTO owner_public_locations(owner_id,latitude,longitude,approximate_location) VALUES(owner,lat,lon,result);
                      RETURN result;
                    END $$`)
                const registered = await owner.post('/api/auth/register').send({ username: `boundary_${suffix}`, email: `boundary_${suffix}@example.com`, countryCode: 'UA', phone: '+38050' + suffix.slice(-7), password: 'StrongPassword1', passwordConfirmation: 'StrongPassword1' })
                expect(registered.status).toBe(201)
                ownerId = registered.body.user.id
                const categoryId = (await owner.get('/api/categories')).body.categories.find((item: { code: string }) => item.code === 'grains').id
                const center = { latitude: 50.6199, longitude: 26.2516 }
                const seeds = (await pool.query(`SELECT round(ST_Y(g::geometry)::numeric,6)::float8 AS latitude, round(ST_X(g::geometry)::numeric,6)::float8 AS longitude
                    FROM generate_series(0,4) n CROSS JOIN LATERAL
                    (SELECT ST_Project(ST_SetSRID(ST_MakePoint($2,$1),4326)::geography,10.05::float8,(n*2*pi()/5)::float8) AS g) p`, [center.latitude, center.longitude])).rows
                for (const [index, point] of seeds.entries()) {
                    const created = await owner.post('/api/products').send({ categoryId, title: `Boundary anchor ${suffix} ${index}`, quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode: 'UA56060470010041018', ...point, status: 'active' })
                    expect(created.status).toBe(201)
                }
                expect(Number((await pool.query('SELECT count(*) FROM owner_public_locations WHERE owner_id=$1', [ownerId])).rows[0].count)).toBe(5)
                const candidates = await pool.query(`WITH sample AS (
                    SELECT ($2::numeric + i * 0.000001)::numeric(9,6) AS lat, ($3::numeric + j * 0.000001)::numeric(9,6) AS lon
                    FROM generate_series(-8,8) i CROSS JOIN generate_series(-12,12) j
                ), assigned AS (
                    SELECT lat, lon, (SELECT x.latitude::text || ':' || x.longitude::text FROM owner_public_locations x
                      WHERE x.owner_id=$1 AND ST_DWithin(ST_SetSRID(ST_MakePoint(x.longitude::float8,x.latitude::float8),4326)::geography,ST_SetSRID(ST_MakePoint(lon::float8,lat::float8),4326)::geography,10)
                      ORDER BY ST_Distance(ST_SetSRID(ST_MakePoint(x.longitude::float8,x.latitude::float8),4326)::geography,ST_SetSRID(ST_MakePoint(lon::float8,lat::float8),4326)::geography),x.latitude,x.longitude LIMIT 1) AS group_key
                    FROM sample WHERE ST_Distance(ST_SetSRID(ST_MakePoint(lon::float8,lat::float8),4326)::geography,ST_SetSRID(ST_MakePoint($3,$2),4326)::geography) <= 0.9
                ), numbered AS (
                    SELECT lat, lon, group_key, row_number() OVER(PARTITION BY group_key ORDER BY lat,lon) AS n FROM assigned WHERE group_key IS NOT NULL
                ) SELECT lat::float8 AS latitude, lon::float8 AS longitude FROM numbered WHERE n<=40 ORDER BY n,group_key`, [ownerId, center.latitude, center.longitude])
                expect(candidates.rows).toHaveLength(200)
                const ids: string[] = []
                for (const [index, point] of candidates.rows.entries()) {
                    const product = index % 2 === 0
                    const payload = product
                        ? { categoryId, title: `Boundary product ${suffix} ${index}`, quantity: 1, unit: 'kg', price: 10, currency: 'UAH', deliveryMode: 'pickup', geoZone: 'Рівне', settlementCode: 'UA56060470010041018', ...point, status: 'active' }
                        : { categoryId, title: `Boundary request ${suffix} ${index}`, description: '', quantity: 1, unit: 'kg', currency: 'UAH', geoArea: 'Рівне', settlementCode: 'UA56060470010041018', countryCode: 'UA', ...point }
                    const result = await owner.post(product ? '/api/products' : '/api/buy-requests').send(payload)
                    expect(result.status).toBe(201)
                    ids.push(product ? result.body.product.id : result.body.buyRequest.id)
                }
                const map = await request(app).get('/api/map/markers').query({ ...center, radiusKm: 1, nearby: true })
                expect(map.status).toBe(200)
                const markers = map.body.markers.filter((item: { id: string }) => ids.includes(item.id))
                expect(markers).toHaveLength(200)
                expect(markers.every((item: { approximate: boolean }) => item.approximate)).toBe(true)
                const distinct = new Set(markers.map((item: { latitude: number; longitude: number }) => `${item.latitude},${item.longitude}`))
                // This is a counterexample, not a test of a production fix.
                expect(distinct.size).toBe(5)
                expect(Number((await pool.query('SELECT count(*) FROM owner_public_locations WHERE owner_id=$1', [ownerId])).rows[0].count)).toBe(5)
                const outside = await pool.query(`SELECT count(*) AS n FROM (
                    SELECT latitude,longitude,approximate_location FROM products WHERE id=ANY($1::uuid[])
                    UNION ALL SELECT latitude,longitude,approximate_location FROM buy_requests WHERE id=ANY($1::uuid[])
                  ) x WHERE ST_Distance(approximate_location,ST_SetSRID(ST_MakePoint(longitude::float8,latitude::float8),4326)::geography) NOT BETWEEN 29.99 AND 100.01`, [ids])
                expect(Number(outside.rows[0].n)).toBe(0)
                const lat = markers.reduce((sum: number, p: { latitude: number }) => sum + p.latitude, 0) / markers.length
                const lon = markers.reduce((sum: number, p: { longitude: number }) => sum + p.longitude, 0) / markers.length
                const result = await pool.query('SELECT ST_Distance(ST_SetSRID(ST_MakePoint($1,$2),4326)::geography,ST_SetSRID(ST_MakePoint($3,$4),4326)::geography) AS metres', [lon, lat, center.longitude, center.latitude])
                console.log(`Boundary prototype: 200 public listings yielded ${distinct.size} independent group points; averaged error ${Number(result.rows[0].metres).toFixed(2)} m.`)
                const bytes = randomBytes(5000 * 5 * 8)
                let within5 = 0, within10 = 0
                for (let trial = 0; trial < 5000; trial++) {
                    let x = 0, y = 0
                    for (let group = 0; group < 5; group++) {
                        const offset = (trial * 5 + group) * 8
                        const angle = bytes.readUInt32BE(offset) / 2 ** 32 * 2 * Math.PI
                        const radius = 40 + bytes.readUInt32BE(offset + 4) / 2 ** 32 * 50
                        x += radius * Math.cos(angle) / 5; y += radius * Math.sin(angle) / 5
                    }
                    const error = Math.hypot(x, y)
                    if (error < 5) within5++
                    if (error < 10) within10++
                }
                console.log(`Independent random-offset simulation: ${within5}/5000 averages below 5 m; ${within10}/5000 below 10 m.`)
                expect(within5).toBeGreaterThan(0)
            } finally {
                if (ownerId) await pool.query('DELETE FROM users WHERE id=$1', [ownerId])
                await pool.query(original)
            }
        }, 300000)
    })
} else {
    describe.skip('10 m spatial-group prototype boundary experiment (isolated QA only)', () => {})
}
