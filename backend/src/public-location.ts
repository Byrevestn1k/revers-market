import type { PoolClient } from 'pg'

export type PublicLocation = { latitude: number; longitude: number }

export function validPublicLocation(value: unknown): value is PublicLocation | null {
    if (value === null) return true
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const point = value as Record<string, unknown>
    return Object.keys(point).length === 2 && typeof point.latitude === 'number' && Number.isFinite(point.latitude)
        && Math.abs(point.latitude) <= 90 && typeof point.longitude === 'number' && Number.isFinite(point.longitude)
        && Math.abs(point.longitude) <= 180
}

export async function savePublicLocation(client: Pick<PoolClient, 'query'>, table: 'products' | 'buy_requests', id: string, value: PublicLocation | null) {
    await client.query(`UPDATE ${table} SET public_location = CASE WHEN $2::float8 IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($3::float8, $2::float8), 4326)::geography END WHERE id = $1`, [id, value?.latitude ?? null, value?.longitude ?? null])
}
