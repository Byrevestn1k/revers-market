import { describe, expect, it } from 'vitest'
import { addressFields, emptyAddress } from './address-model'

describe('listing location privacy', () => {
    it('defaults to approximate without changing the selected point', () => {
        const coordinates = { latitude: 50.6199, longitude: 26.2516 }
        expect(addressFields({ ...emptyAddress(), coordinates })).toMatchObject({
            ...coordinates,
            showExactLocation: false,
        })
    })

    it('sends only the explicitly selected precision without changing other fields', () => {
        const location = { ...emptyAddress(), city: 'Рівне', coordinates: { latitude: 50.6199, longitude: 26.2516 }, showExactLocation: true }
        const exact = addressFields(location)
        const approximate = addressFields({ ...location, showExactLocation: false })
        expect(exact.showExactLocation).toBe(true)
        expect(approximate).toEqual({ ...exact, showExactLocation: false })
    })

    it('publishes the selected landmark only after confirmation', () => {
        const location = { ...emptyAddress(), coordinates: { latitude: 50.6199, longitude: 26.2516 } }
        expect(addressFields(location).publicLocation).toBeNull()
        expect(addressFields({ ...location, publicLocationConfirmed: true, publicSettlement: { code: 'UA56060470010041018', name: 'Рівне', type: 'city', district: '', region: 'Рівненська область', community: '' } }).publicLocation).toEqual({ ...location.coordinates, settlementCode: 'UA56060470010041018' })
    })
})
