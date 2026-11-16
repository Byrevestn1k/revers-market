import { validPublicLocation } from './public-location.js'
import { validateSettlement } from './settlements.js'
import { validateDeliveryOptions } from './delivery-compatibility.js'
export const PRODUCT_STATUSES = ['draft', 'active', 'paused', 'sold', 'expired'] as const
export const DELIVERY_MODES = ['pickup', 'seller_delivery', 'carrier', 'flexible'] as const
export const PRODUCT_UNITS = ['kg', 'ton', 'litre', 'piece', 'box'] as const

export type ProductStatus = typeof PRODUCT_STATUSES[number]
export type DeliveryMode = typeof DELIVERY_MODES[number]
export type ProductUnit = typeof PRODUCT_UNITS[number]

export type ProductInput = {
    categoryId: string
    title: string
    description?: string
    quantity: number
    unit: ProductUnit
    price: number
    currency: string
    deliveryMode: DeliveryMode
    deliveryOptions?: import('./delivery-compatibility.js').DeliveryOption[]
    geoZone: string
    settlementCode?: string | null
    address?: string | null
    addressVisibility?: 'private' | 'public'
    addressVisibilityConsent?: boolean
    mapLocationMode?: 'profile' | 'pin' | 'address' | 'approximate'
    latitude?: number | null
    longitude?: number | null
    status?: ProductStatus
    expiresAt?: string | null
    photos?: ProductPhotoInput[]
}

export type ProductPhotoInput = { url?: string; dataUrl?: string; alt?: string }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const supportedPhotoProtocols = new Set(['http:', 'https:'])
const dataPhotoPattern = /^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/=]+$/i

export const validateProductInput = (input: Record<string, unknown>, partial = false): string[] => {
    const errors: string[] = validateSettlement(input, 'geoZone')
    const required = (field: string) => !partial || field in input
    if (required('categoryId') && (typeof input.categoryId !== 'string' || !uuidPattern.test(input.categoryId))) errors.push('categoryId')
    if (required('title') && (typeof input.title !== 'string' || input.title.trim().length < 2 || input.title.trim().length > 160)) errors.push('title')
    if (required('description') && input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 5000)) errors.push('description')
    // PostgreSQL stores product quantities to three decimal places; smaller
    // positive values round to zero and cannot represent available stock.
    if (required('quantity') && (typeof input.quantity !== 'number' || !Number.isFinite(input.quantity) || input.quantity < 0.0005)) errors.push('quantity')
    if (required('unit') && !PRODUCT_UNITS.includes(input.unit as ProductUnit)) errors.push('unit')
    if (required('price') && (typeof input.price !== 'number' || !Number.isFinite(input.price) || input.price < 0)) errors.push('price')
    if (required('currency') && (typeof input.currency !== 'string' || !/^[A-Z]{3}$/.test(input.currency))) errors.push('currency')
    if (required('deliveryMode') && !DELIVERY_MODES.includes(input.deliveryMode as DeliveryMode)) errors.push('deliveryMode')
    if (input.deliveryOptions !== undefined && !validateDeliveryOptions(input.deliveryOptions, 'seller')) errors.push('deliveryOptions')
    if (required('geoZone') && (typeof input.geoZone !== 'string' || input.geoZone.trim().length < 1 || input.geoZone.length > 160)) errors.push('geoZone')
    if (input.address !== undefined && input.address !== null && (typeof input.address !== 'string' || input.address.length > 500)) errors.push('address')
    if (input.addressVisibility !== undefined && input.addressVisibility !== 'private' && input.addressVisibility !== 'public') errors.push('addressVisibility')
    if ('publicLocation' in input && !validPublicLocation(input.publicLocation)) errors.push('publicLocation')
    if (input.showExactLocation !== undefined && typeof input.showExactLocation !== 'boolean') errors.push('showExactLocation')
    if (input.mapLocationMode !== undefined && !['profile', 'pin', 'address', 'approximate'].includes(String(input.mapLocationMode))) errors.push('mapLocationMode')
    if (input.addressVisibility === 'public' && input.addressVisibilityConsent !== true) errors.push('addressVisibilityConsent')
    if (input.addressVisibility === 'public' && (typeof input.address !== 'string' || !input.address.trim() || typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || typeof input.longitude !== 'number' || !Number.isFinite(input.longitude))) errors.push('addressVisibility')
    if (['pin', 'address'].includes(String(input.mapLocationMode)) && !input.publicLocation && (typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || typeof input.longitude !== 'number' || !Number.isFinite(input.longitude))) errors.push('mapLocationMode')
    if (input.mapLocationMode === 'address' && (typeof input.address !== 'string' || !input.address.trim())) errors.push('mapLocationMode')
    if (input.latitude !== undefined && (input.latitude !== null && (typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90))) errors.push('latitude')
    if (input.longitude !== undefined && (input.longitude !== null && (typeof input.longitude !== 'number' || !Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180))) errors.push('longitude')
    if (input.status !== undefined && !PRODUCT_STATUSES.includes(input.status as ProductStatus)) errors.push('status')
    if (input.expiresAt !== undefined && input.expiresAt !== null && (typeof input.expiresAt !== 'string' || Number.isNaN(Date.parse(input.expiresAt)))) errors.push('expiresAt')
    if (input.photos !== undefined) {
        if (!Array.isArray(input.photos) || input.photos.length > 8) errors.push('photos')
        else input.photos.forEach((photo) => {
            if (!photo || typeof photo !== 'object') { errors.push('photos'); return }
            const photoInput = photo as ProductPhotoInput
            const hasRemoteUrl = typeof photoInput.url === 'string'
            const hasDataUrl = typeof photoInput.dataUrl === 'string'
            if (!hasRemoteUrl && !hasDataUrl) { errors.push('photos'); return }
            if (hasRemoteUrl && !(partial && photoInput.url!.startsWith('/uploads/products/'))) {
                try {
                    const url = new URL(photoInput.url!)
                    if (!supportedPhotoProtocols.has(url.protocol) || photoInput.url!.length > 2048) errors.push('photos')
                } catch { errors.push('photos') }
            }
            if (hasDataUrl && (!dataPhotoPattern.test(photoInput.dataUrl!) || photoInput.dataUrl!.length > 7_000_000)) errors.push('photos')
            if ((photo as ProductPhotoInput).alt !== undefined && (typeof (photo as ProductPhotoInput).alt !== 'string' || (photo as ProductPhotoInput).alt!.length > 200)) errors.push('photos')
        })
    }
    return [...new Set(errors)]
}
