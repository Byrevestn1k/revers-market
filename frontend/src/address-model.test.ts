import { describe, expect, it } from 'vitest'
import { addressFields, emptyAddress, listingDeliveryPlace } from './address-model'

describe('listing location privacy', () => {
    it('does not send a public point without a selected settlement', () => {
        const coordinates = { latitude: 50.6199, longitude: 26.2516 }
        expect(addressFields({ ...emptyAddress(), coordinates })).toMatchObject({
            latitude: null, longitude: null,
            publicLocation: null,
        })
    })

    it('copies a delivery center instead of retaining a mutable point reference', () => {
        const location = { ...emptyAddress(), coordinates: { latitude: 50.6199, longitude: 26.2516 }, publicLocationConfirmed: true, publicSettlement: { code: 'UA56060470010041018', name: 'Рівне', type: 'city' as const, district: '', region: 'Рівненська область', community: '' } }
        const delivery = listingDeliveryPlace(location)
        location.coordinates.latitude = 50.5206
        expect(delivery?.publicPoint?.latitude).toBe(50.6199)
    })

    it('publishes the selected landmark only after confirmation', () => {
        const location = { ...emptyAddress(), coordinates: { latitude: 50.6199, longitude: 26.2516 } }
        expect(addressFields(location).publicLocation).toBeNull()
        expect(addressFields({ ...location, publicLocationConfirmed: true, publicSettlement: { code: 'UA56060470010041018', name: 'Рівне', type: 'city', district: '', region: 'Рівненська область', community: '' } }).publicLocation).toEqual({ ...location.coordinates, settlementCode: 'UA56060470010041018' })
    })
})
