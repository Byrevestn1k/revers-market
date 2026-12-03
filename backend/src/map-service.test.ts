import { describe, expect, it } from 'vitest'
import { MapService, adaptiveRadius, clampRadius, regionCondition, syncMapFilters, viewportConditions, type MapProviderAdapter } from './map-service.js'

describe('MapService primitives', () => {
    it('uses the public point for nearby radius and distance for both listing types', async () => {
        const queries: string[] = []
        const service = new MapService({ query: async (sql: string) => { queries.push(sql); return { rows: [] } } } as any)
        await service.findMarkers({ latitude: 50.62, longitude: 26.25 }, { exactDistance: true, radiusKm: 1 })
        expect(queries).toHaveLength(2)
        for (const sql of queries) {
            expect(sql).toContain('cos(radians(public_point.latitude))')
            expect(sql).not.toContain('cos(radians(p.latitude))')
            expect(sql).not.toContain('cos(radians(r.latitude))')
        }
    })
    it('preserves the point supplied by the public projection and previews', async () => {
        const row = { id: 'product', title: 'Товар', latitude: 50.625951, longitude: 26.270642, category_id: 'category', category_name: 'Категорія', image_index: 7, price: '100', currency: 'UAH', photo_url: 'https://example.com/product.jpg', distance_km: 1 }
        const service = new MapService({ query: async () => ({ rows: [{ ...row, is_demo: false }, { ...row, id: 'demo', is_demo: true }] }) } as any)
        const markers = await service.findMarkers({ latitude: 50.62, longitude: 26.25 }, { showBuyRequests: false })
        expect(markers[0].latitude).toBe(50.625951)
        expect(markers[0].longitude).toBe(26.270642)
        expect(markers[1].latitude).toBe(50.625951)
        expect(markers[1].longitude).toBe(26.270642)
        expect(markers[1].photoUrl).toBe(row.photo_url)
        expect(markers[1].category.imageIndex).toBe(7)
        expect(markers[1].price).toEqual({ amount: 100, currency: 'UAH' })
    })
    it('returns creation date and the public seller rating in product previews', async () => {
        const row = { id: 'product', title: 'Мед', latitude: 50.62, longitude: 26.25, category_id: 'category', category_name: 'Продукти', price: '100', currency: 'UAH', distance_km: 1, created_at: new Date('2026-03-04T10:30:00Z'), owner_id: 'seller', owner_username: 'seller', owner_nickname: 'Пасічник', seller_rating: '10.50' }
        const service = new MapService({ query: async () => ({ rows: [row] }) } as any)
        const [marker] = await service.findMarkers({ latitude: 50.62, longitude: 26.25 }, { showBuyRequests: false })
        expect(marker.createdAt).toBe('2026-03-04T10:30:00.000Z')
        expect(marker.owner?.sellerRating).toBe(10.5)
        expect(marker.latitude).toBe(50.62)
    })
    it('restricts markers to the viewport using bound parameters', () => {
        const values: unknown[] = [50, 26, 25]
        expect(viewportConditions('p', { south: 50.6, north: 50.7, west: 26.2, east: 26.3 }, values)).toEqual(['p.latitude BETWEEN $4 AND $5', 'p.longitude BETWEEN $6 AND $7'])
        expect(values).toEqual([50, 26, 25, 50.6, 50.7, 26.2, 26.3])
        expect(viewportConditions('r', { south: -10, north: 10, west: 170, east: -170 }, [])).toEqual(['r.latitude BETWEEN $1 AND $2', '(r.longitude >= $3 OR r.longitude <= $4)'])
    })
    it('clamps configurable radius and adapts it to zoom', () => {
        expect(clampRadius(-3)).toBe(.2)
        expect(clampRadius(999)).toBe(200)
        expect(adaptiveRadius(100, 14)).toBe(10)
        expect(adaptiveRadius(10, 7)).toBe(50)
    })

    it('keeps filter and map state synchronized', () => {
        expect(syncMapFilters({ geoZone: '  Kyiv  ', region: ' Рівненська область ', showProducts: false })).toEqual({ geoZone: 'Kyiv', region: 'Рівненська область', radiusKm: 25, showProducts: false, showBuyRequests: true })
    })

    it('filters a region by its settlement codes instead of its text label', () => {
        const values: unknown[] = []
        const condition = regionCondition('p.settlement_code', 'p.geo_zone', 'Рівненська область', values)
        expect(condition).toContain('p.settlement_code = ANY($1::text[])')
        expect(condition).toContain('p.geo_zone')
        expect(values[0]).toContain('UA56060470010041018')
        expect(values[1]).toBe('Рівненська область')
    })

    it('allows replacing the map provider through the adapter contract', () => {
        const adapter: MapProviderAdapter = {
            toProviderPoint: (point) => ({ lat: point.latitude, lng: point.longitude }),
            fromProviderPoint: (point) => {
                if (!point || typeof point !== 'object' || !('lat' in point) || !('lng' in point)) return null
                return { latitude: Number(point.lat), longitude: Number(point.lng) }
            },
        }
        const point = { latitude: 50.45, longitude: 30.52 }
        expect(adapter.fromProviderPoint(adapter.toProviderPoint(point))).toEqual(point)
    })
})
