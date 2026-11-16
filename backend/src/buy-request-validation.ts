import { validPublicLocation } from './public-location.js'
import { validateSettlement } from './settlements.js'
import { countryDialCodes } from './validation.js'
import { RECEIPT_METHODS } from './demand-matching.js'
import { validateDeliveryOptions } from './delivery-compatibility.js'
export const BUY_REQUEST_STATUSES = ['open', 'partially_selected', 'partially_completed', 'completed', 'partially_fulfilled', 'fulfilled', 'cancelled', 'expired'] as const
export const OFFER_STATUSES = ['draft', 'submitted', 'accepted', 'partially_accepted', 'rejected', 'withdrawn', 'expired'] as const
export const FULFILLMENT_MODES = ['single_seller', 'multiple_sellers'] as const
export const REQUEST_UNITS = ['kg', 'ton', 'litre', 'piece', 'box'] as const

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const validPrice = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const validQuantity = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0
const validDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const requestPhotoPattern = /^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/=]+$/i
const validImageBytes = (dataUrl: string) => {
    const match = dataUrl.match(requestPhotoPattern)
    if (!match) return false
    const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) return false
    const type = match[1].toLowerCase()
    if (type === 'png') return bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    if (type === 'jpeg') return bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
    if (type === 'gif') return ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii'))
    return bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
}

export const validRequestPhotos = (value: unknown): boolean => Array.isArray(value) && value.length <= 8 && value.every((photo) => {
    if (!photo || typeof photo !== 'object') return false
    const item = photo as Record<string, unknown>
    if (item.alt !== undefined && (typeof item.alt !== 'string' || item.alt.length > 200)) return false
    if (typeof item.url === 'string') return /^\/uploads\/buy-requests\/[0-9a-f-]+\/[0-9a-f-]+\/\d+\.(jpg|png|webp|gif)$/i.test(item.url) && item.dataUrl === undefined
    return typeof item.dataUrl === 'string' && item.dataUrl.length <= 7_000_000 && validImageBytes(item.dataUrl) && item.url === undefined
})

export const validOfferPhotos = (value: unknown): boolean => Array.isArray(value) && value.length <= 8 && value.every((photo) => {
    if (!photo || typeof photo !== 'object') return false
    const item = photo as Record<string, unknown>
    if (item.alt !== undefined && (typeof item.alt !== 'string' || item.alt.length > 200)) return false
    if (typeof item.url === 'string') return item.url.length <= 2048 && (/^\/uploads\/offers\/[0-9a-f-]+\/[0-9a-z-]+\/\d+\.(jpg|png|webp|gif)$/i.test(item.url) || /^\/uploads\/products\/[0-9a-f-]+(?:\/[0-9a-f-]+)?\/\d+\.(jpg|png|webp|gif)$/i.test(item.url) || /^https:\/\//i.test(item.url)) && item.dataUrl === undefined
    return typeof item.dataUrl === 'string' && item.dataUrl.length <= 7_000_000 && validImageBytes(item.dataUrl) && item.url === undefined
})

export const validateBuyRequestInput = (input: Record<string, unknown>, partial = false): string[] => {
    const errors: string[] = validateSettlement(input, 'geoArea')
    // For a create every required field must be present; for PATCH validate
    // every field that was supplied without demanding the rest of the model.
    const required = (field: string) => !partial || field in input
    if (required('categoryId') && (typeof input.categoryId !== 'string' || !uuidPattern.test(input.categoryId))) errors.push('categoryId')
    if (input.productId !== undefined && input.productId !== null && (typeof input.productId !== 'string' || !uuidPattern.test(input.productId))) errors.push('productId')
    if (required('title') && (typeof input.title !== 'string' || input.title.trim().length < 2 || input.title.trim().length > 160)) errors.push('title')
    if (required('description') && (typeof input.description !== 'string' || input.description.length > 5000)) errors.push('description')
    if (required('quantity') && !validQuantity(input.quantity)) errors.push('quantity')
    if (required('unit') && !REQUEST_UNITS.includes(input.unit as typeof REQUEST_UNITS[number])) errors.push('unit')
    if (required('currency') && (typeof input.currency !== 'string' || !/^[A-Z]{3}$/.test(input.currency))) errors.push('currency')
    if (required('geoArea') && (typeof input.geoArea !== 'string' || input.geoArea.trim().length < 1 || input.geoArea.length > 160)) errors.push('geoArea')
    if (input.latitude != null && (typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90)) errors.push('latitude')
    if (input.longitude != null && (typeof input.longitude !== 'number' || !Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180)) errors.push('longitude')
    if (input.delivery !== undefined && !['no', 'yes', 'preferred'].includes(String(input.delivery))) errors.push('delivery')
    if (input.receiptMethod != null && !RECEIPT_METHODS.includes(input.receiptMethod as typeof RECEIPT_METHODS[number])) errors.push('receiptMethod')
    if (input.deliveryOptions !== undefined && !validateDeliveryOptions(input.deliveryOptions, 'buyer')) errors.push('deliveryOptions')
    if (input.receiptMethod === 'SELF_PICKUP' && (input.delivery === 'yes' || input.deliveryRequired === true || input.preferredDelivery != null && input.preferredDelivery !== 'pickup')) errors.push('receiptMethod')
    if (input.receiptMethod === 'SELLER_DELIVERY' && (input.delivery === 'no' || input.deliveryRequired === false || input.preferredDelivery != null && input.preferredDelivery !== 'seller_delivery')) errors.push('receiptMethod')
    if (input.countryCode != null && (typeof input.countryCode !== 'string' || !countryDialCodes[input.countryCode])) errors.push('countryCode')
    if (input.settlementCode != null && input.countryCode != null && input.countryCode !== 'UA') errors.push('countryCode')
    if (input.deliveryRequired !== undefined && typeof input.deliveryRequired !== 'boolean') errors.push('deliveryRequired')
    if (input.preferredDelivery !== undefined && input.preferredDelivery !== null && (typeof input.preferredDelivery !== 'string' || input.preferredDelivery.length > 160)) errors.push('preferredDelivery')
    if (input.address !== undefined && input.address !== null && (typeof input.address !== 'string' || input.address.length > 500)) errors.push('address')
    if (input.addressVisibility !== undefined && input.addressVisibility !== 'private' && input.addressVisibility !== 'public') errors.push('addressVisibility')
    if ('publicLocation' in input && !validPublicLocation(input.publicLocation)) errors.push('publicLocation')
    if (input.showExactLocation !== undefined && typeof input.showExactLocation !== 'boolean') errors.push('showExactLocation')
    if (input.mapLocationMode !== undefined && !['profile', 'pin', 'address', 'approximate'].includes(String(input.mapLocationMode))) errors.push('mapLocationMode')
    if (input.addressVisibility === 'public' && input.addressVisibilityConsent !== true) errors.push('addressVisibilityConsent')
    if (input.addressVisibility === 'public' && (typeof input.address !== 'string' || !input.address.trim() || typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || typeof input.longitude !== 'number' || !Number.isFinite(input.longitude))) errors.push('addressVisibility')
    if (['pin', 'address'].includes(String(input.mapLocationMode)) && !input.publicLocation && (typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || typeof input.longitude !== 'number' || !Number.isFinite(input.longitude))) errors.push('mapLocationMode')
    if (input.mapLocationMode === 'address' && (typeof input.address !== 'string' || !input.address.trim())) errors.push('mapLocationMode')
    if (input.minPrice !== undefined && input.minPrice !== null && !validPrice(input.minPrice)) errors.push('minPrice')
    if (input.maxPrice !== undefined && input.maxPrice !== null && !validPrice(input.maxPrice)) errors.push('maxPrice')
    if (input.exactPrice !== undefined && input.exactPrice !== null && !validPrice(input.exactPrice)) errors.push('exactPrice')
    if (input.exactPrice !== undefined && input.exactPrice !== null && (input.minPrice !== undefined || input.maxPrice !== undefined)) errors.push('priceMode')
    if (validPrice(input.minPrice) && validPrice(input.maxPrice) && (input.minPrice as number) > (input.maxPrice as number)) errors.push('priceRange')
    if (input.deadline !== undefined && input.deadline !== null && !validDate(input.deadline)) errors.push('deadline')
    if (input.status !== undefined && !BUY_REQUEST_STATUSES.includes(input.status as typeof BUY_REQUEST_STATUSES[number])) errors.push('status')
    if (input.fulfillmentMode !== undefined && !FULFILLMENT_MODES.includes(input.fulfillmentMode as typeof FULFILLMENT_MODES[number])) errors.push('fulfillmentMode')
    if (input.photos !== undefined && !validRequestPhotos(input.photos)) errors.push('photos')
    return [...new Set(errors)]
}

export const validateOfferInput = (input: Record<string, unknown>, partial = false): string[] => {
    const errors: string[] = []
    const required = (field: string) => !partial || field in input
    if (required('quantity') && !validQuantity(input.quantity)) errors.push('quantity')
    if (input.productId !== undefined && input.productId !== null && (typeof input.productId !== 'string' || !uuidPattern.test(input.productId))) errors.push('productId')
    if (required('unit') && !REQUEST_UNITS.includes(input.unit as typeof REQUEST_UNITS[number])) errors.push('unit')
    if (required('price') && !validPrice(input.price)) errors.push('price')
    if (required('currency') && (typeof input.currency !== 'string' || !/^[A-Z]{3}$/.test(input.currency))) errors.push('currency')
    if (required('delivery') && (typeof input.delivery !== 'string' || input.delivery.trim().length < 1 || input.delivery.length > 160)) errors.push('delivery')
    if (input.deliveryOptions !== undefined && !validateDeliveryOptions(input.deliveryOptions, 'seller')) errors.push('deliveryOptions')
    if (input.deliveryPrice !== undefined && !validPrice(input.deliveryPrice)) errors.push('deliveryPrice')
    if (input.availableAt !== undefined && (typeof input.availableAt !== 'string' || input.availableAt.length > 160)) errors.push('availableAt')
    if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 5000)) errors.push('note')
    if (input.additionalPhotoUrl !== undefined && input.additionalPhotoUrl !== null) {
        try { const url = new URL(String(input.additionalPhotoUrl)); if (!['http:', 'https:'].includes(url.protocol) || String(input.additionalPhotoUrl).length > 2048) errors.push('additionalPhotoUrl') } catch { errors.push('additionalPhotoUrl') }
    }
    if (input.validUntil !== undefined && input.validUntil !== null && !validDate(input.validUntil)) errors.push('validUntil')
    if (input.title !== undefined && (typeof input.title !== 'string' || input.title.trim().length < 2 || input.title.trim().length > 160)) errors.push('title')
    if (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 5000)) errors.push('description')
    if (input.characteristics !== undefined && (typeof input.characteristics !== 'string' || input.characteristics.length > 3000)) errors.push('characteristics')
    if (input.creationMode !== undefined && !['product', 'manual', 'request_terms'].includes(String(input.creationMode))) errors.push('creationMode')
    if (input.photos !== undefined && !validOfferPhotos(input.photos)) errors.push('photos')
    return [...new Set(errors)]
}
