import type { PoolClient } from 'pg'
import { getSettlement, normalizeSettlementName, searchSettlements } from './settlements.js'
import { settlementAdministrativeBoundary, withinCityOrDistance } from './city-boundaries.js'

export type PublicLocation = { latitude: number; longitude: number; settlementCode: string; confirmCity?: boolean }
export type PublicSettlementConfirmation = 'polygon' | 'reverse' | 'owner'

export function validPublicLocation(value: unknown): value is PublicLocation | null {
    if (value === null) return true
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const point = value as Record<string, unknown>
    return Object.keys(point).every(key => ['latitude', 'longitude', 'settlementCode', 'confirmCity'].includes(key)) && (point.confirmCity === undefined || typeof point.confirmCity === 'boolean') && typeof point.settlementCode === 'string' && Boolean(getSettlement(point.settlementCode)) && typeof point.latitude === 'number' && Number.isFinite(point.latitude)
        && Math.abs(point.latitude) <= 90 && typeof point.longitude === 'number' && Number.isFinite(point.longitude)
        && Math.abs(point.longitude) <= 180
}

export async function verifyPublicLocation(value: PublicLocation | null): Promise<PublicSettlementConfirmation | 'none' | 'conflict' | null> {
    if (value === null) return 'none'
    const settlement = getSettlement(value.settlementCode)
    if (!settlement) return null
    const boundary = await settlementAdministrativeBoundary(settlement)
    if (boundary?.source?.settlementCode === settlement.code) return withinCityOrDistance(value, boundary, 0) ? 'polygon' : 'conflict'
    try {
        const params = new URLSearchParams({ lat: String(value.latitude), lon: String(value.longitude), format: 'jsonv2', zoom: '18', addressdetails: '1', 'accept-language': 'uk' })
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { 'User-Agent': process.env.OSM_USER_AGENT || 'NavpakyMarketplace/1.0 (delivery geography)' }, signal: AbortSignal.timeout(8000) })
        if (response.ok) {
            const result = await response.json() as { address?: Record<string, string> }
            const address = result.address
            if (address?.country_code && address.country_code.toLowerCase() !== 'ua') return 'conflict'
            const names = [address?.city, address?.town, address?.village, address?.hamlet].filter((name): name is string => Boolean(name))
            if (names.length && !names.some(name => normalizeSettlementName(name) === normalizeSettlementName(settlement.name))) return 'conflict'
            const area = (name: string) => normalizeSettlementName(name).replace(/\s*(?:область|обл\.?)$/u, '').trim()
            if (address?.state && area(address.state) !== area(settlement.region)) return 'conflict'
            const peers = searchSettlements(settlement.name).settlements.filter(item => normalizeSettlementName(item.name) === normalizeSettlementName(settlement.name) && area(item.region) === area(settlement.region))
            let identified = peers
            const district = address?.county ?? address?.state_district ?? address?.district
            const normalizeDistrict = (name: string) => normalizeSettlementName(name).replace(/\s*(?:район|р-н)$/u, '').trim()
            if (district && peers.some(item => normalizeDistrict(item.district) === normalizeDistrict(district))) identified = identified.filter(item => normalizeDistrict(item.district) === normalizeDistrict(district))
            const community = address?.municipality
            const normalizeCommunity = (name: string) => normalizeSettlementName(name).replace(/\s*(?:(?:міська|селищна|сільська)\s+)?(?:територіальна\s+)?громада$/u, '').trim()
            if (community && identified.some(item => normalizeCommunity(item.community) === normalizeCommunity(community))) identified = identified.filter(item => normalizeCommunity(item.community) === normalizeCommunity(community))
            if (identified.length === 1 && identified[0].code !== settlement.code) return 'conflict'
            if (identified.length === 1 && new Set(names.map(normalizeSettlementName)).size === 1 && address?.country_code?.toLowerCase() === 'ua' && address?.state) return 'reverse'
        }
    } catch { /* An unavailable provider is not a verified location. */ }
    return value.confirmCity === true ? 'owner' : null
}

export async function savePublicLocation(client: Pick<PoolClient, 'query'>, table: 'products' | 'buy_requests', id: string, value: PublicLocation | null, confirmation: PublicSettlementConfirmation | 'none') {
    await client.query(`UPDATE ${table} SET public_location = CASE WHEN $2::float8 IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($3::float8, $2::float8), 4326)::geography END, public_settlement_code = $4, public_settlement_name = $5, public_settlement_confirmation = $6 WHERE id = $1`, [id, value?.latitude ?? null, value?.longitude ?? null, value?.settlementCode ?? null, value ? getSettlement(value.settlementCode)?.name ?? null : null, confirmation === 'none' ? null : confirmation])
}
