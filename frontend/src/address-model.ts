export type Coordinates = { latitude: number; longitude: number }
import type { SelectedSettlement } from './settlement-model'
export type AddressVisibility = 'private' | 'public'
export type ListingMapLocationMode = 'profile' | 'pin' | 'address' | 'approximate'
export type AddressValue = { address: string; city: string; coordinates: Coordinates | null; settlement?: SelectedSettlement | null; publicSettlement?: SelectedSettlement | null; confirmPublicCity?: boolean; addressVisibility?: AddressVisibility; addressVisibilityConsent?: boolean; mapLocationMode?: ListingMapLocationMode; showExactLocation?: boolean; publicLocationConfirmed?: boolean }
export const emptyAddress = (): AddressValue => ({ address: '', city: '', coordinates: null, addressVisibility: 'private', addressVisibilityConsent: false })
export function validCoordinates(point: Coordinates | null | undefined): point is Coordinates {
    return Boolean(point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && point.latitude >= -90 && point.latitude <= 90 && point.longitude >= -180 && point.longitude <= 180)
}
export function addressFields(location: AddressValue) {
    return { address: location.address.trim() || null, settlementCode: location.settlement?.code ?? null, addressVisibility: location.addressVisibility ?? 'private', addressVisibilityConsent: location.addressVisibility === 'public' && location.addressVisibilityConsent === true, mapLocationMode: location.mapLocationMode ?? 'profile', showExactLocation: location.showExactLocation === true, publicLocation: location.publicLocationConfirmed && validCoordinates(location.coordinates) && location.publicSettlement ? { ...location.coordinates, settlementCode: location.publicSettlement.code, ...(location.confirmPublicCity ? { confirmCity: true } : {}) } : null, ...(validCoordinates(location.coordinates) ? location.coordinates : { latitude: null, longitude: null }) }
}
