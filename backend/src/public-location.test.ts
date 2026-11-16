import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./city-boundaries.js', () => ({ settlementAdministrativeBoundary: vi.fn(), withinCityOrDistance: vi.fn() }))
import { settlementAdministrativeBoundary, withinCityOrDistance } from './city-boundaries.js'
import { validPublicLocation, verifyPublicLocation } from './public-location.js'

const point = { latitude: 50.5206, longitude: 26.2425, settlementCode: 'UA56060250010051586' }
const boundary = { rings: [], maxDistanceKm: 0, source: { provider: 'OSM' as const, osmType: 'relation', osmId: 1, settlementCode: point.settlementCode } }

afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals() })

describe('public settlement confirmation', () => {
    it('uses a matching polygon and rejects a point outside it', async () => {
        vi.mocked(settlementAdministrativeBoundary).mockResolvedValue(boundary)
        vi.mocked(withinCityOrDistance).mockReturnValueOnce(true).mockReturnValueOnce(false)
        expect(await verifyPublicLocation(point)).toBe('polygon')
        expect(await verifyPublicLocation({ ...point, confirmCity: true })).toBe('conflict')
    })

    it('uses structured reverse geography when a polygon is unavailable', async () => {
        vi.mocked(settlementAdministrativeBoundary).mockResolvedValue(null)
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ address: { town: 'Здолбунів', state: 'Рівненська область', country_code: 'ua' } }) }))
        expect(await verifyPublicLocation(point)).toBe('reverse')
    })

    it('rejects a clear contradiction even with owner confirmation', async () => {
        vi.mocked(settlementAdministrativeBoundary).mockResolvedValue(null)
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ address: { city: 'Рівне', state: 'Рівненська область', country_code: 'ua' } }) }))
        expect(await verifyPublicLocation({ ...point, confirmCity: true })).toBe('conflict')
    })

    it('requires explicit owner confirmation when reverse geography is missing or ambiguous', async () => {
        vi.mocked(settlementAdministrativeBoundary).mockResolvedValue(null)
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
        expect(await verifyPublicLocation(point)).toBeNull()
        expect(await verifyPublicLocation({ ...point, confirmCity: true })).toBe('owner')
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ address: { town: 'Здолбунів', city: 'Рівне', state: 'Рівненська область', country_code: 'ua' } }) }))
        expect(await verifyPublicLocation(point)).toBeNull()
        expect(await verifyPublicLocation({ ...point, confirmCity: true })).toBe('owner')
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ address: { state: 'Рівненська область', country_code: 'ua' } }) }))
        expect(await verifyPublicLocation(point)).toBeNull()
        expect(await verifyPublicLocation({ ...point, confirmCity: true })).toBe('owner')
    })

    it('does not silently merge same-named settlements in one region', async () => {
        vi.mocked(settlementAdministrativeBoundary).mockResolvedValue(null)
        const village = { ...point, settlementCode: 'UA56020010010036945' }
        const reverse = (district?: string) => ({ ok: true, json: async () => ({ address: { village: 'Антонівка', state: 'Рівненська область', country_code: 'ua', ...(district ? { district } : {}) } }) })
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reverse()))
        expect(await verifyPublicLocation(village)).toBeNull()
        expect(await verifyPublicLocation({ ...village, confirmCity: true })).toBe('owner')
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reverse('Рівненський район')))
        expect(await verifyPublicLocation({ ...village, confirmCity: true })).toBe('conflict')
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reverse('Вараський район')))
        expect(await verifyPublicLocation(village)).toBe('reverse')
    })

    it('validates the confirmation flag and settlement code', () => {
        expect(validPublicLocation({ ...point, confirmCity: true })).toBe(true)
        expect(validPublicLocation({ ...point, confirmCity: 'yes' })).toBe(false)
        expect(validPublicLocation({ ...point, settlementCode: 'unknown' })).toBe(false)
    })

    it.skip('accepts a stable international city identity', () => {
        expect(validPublicLocation({ latitude: 52.2297, longitude: 21.0122, settlementCode: 'osm:relation:336075', settlementName: 'Варшава', region: 'Мазовецьке воєводство', countryCode: 'PL' })).toBe(true)
    })
})
