import type { PoolClient } from 'pg'
import { getSettlement } from './settlements.js'
import { verifiedSettlementPoint } from './delivery-geography.js'

export type PublicLocation = { latitude: number; longitude: number; settlementCode: string }

export function validPublicLocation(value: unknown): value is PublicLocation | null {
    if (value === null) return true
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const point = value as Record<string, unknown>
    return Object.keys(point).length === 3 && typeof point.settlementCode === 'string' && Boolean(getSettlement(point.settlementCode)) && typeof point.latitude === 'number' && Number.isFinite(point.latitude)
        && Math.abs(point.latitude) <= 90 && typeof point.longitude === 'number' && Number.isFinite(point.longitude)
        && Math.abs(point.longitude) <= 180
}

export async function verifyPublicLocation(value: PublicLocation | null) {
    return value === null || verifiedSettlementPoint(value.settlementCode, value)
}

export async function savePublicLocation(client: Pick<PoolClient, 'query'>, table: 'products' | 'buy_requests', id: string, value: PublicLocation | null) {
    await client.query(`UPDATE ${table} SET public_location = CASE WHEN $2::float8 IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($3::float8, $2::float8), 4326)::geography END, public_settlement_code = $4, public_settlement_name = $5 WHERE id = $1`, [id, value?.latitude ?? null, value?.longitude ?? null, value?.settlementCode ?? null, value ? getSettlement(value.settlementCode)?.name ?? null : null])
}
