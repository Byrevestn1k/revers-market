// Shared projection for discovery and matching queries.
export const listingPublicLocationSql = (alias: 'p' | 'r', label: 'geo_zone' | 'geo_area', projection = 'public_point') => `
    CROSS JOIN LATERAL (SELECT
        CASE WHEN ${alias}.public_location IS NOT NULL AND ${alias}.public_settlement_code IS NOT NULL AND ${alias}.public_settlement_confirmation IS NOT NULL THEN ST_Y(${alias}.public_location::geometry) END AS latitude,
        CASE WHEN ${alias}.public_location IS NOT NULL AND ${alias}.public_settlement_code IS NOT NULL AND ${alias}.public_settlement_confirmation IS NOT NULL THEN ST_X(${alias}.public_location::geometry) END AS longitude,
        CASE WHEN ${alias}.public_location IS NOT NULL AND ${alias}.public_settlement_code IS NOT NULL AND ${alias}.public_settlement_confirmation IS NOT NULL THEN ${alias}.public_settlement_code END AS settlement_code,
        ${alias}.public_settlement_confirmation AS confirmation, ${alias}.show_exact_location AS exact,
        CASE WHEN ${alias}.public_location IS NOT NULL AND ${alias}.public_settlement_code IS NOT NULL AND ${alias}.public_settlement_confirmation IS NOT NULL THEN ${alias}.public_settlement_name END AS ${label}
    ) ${projection}`

export const requestPublicLocationSql = listingPublicLocationSql('r', 'geo_area')
