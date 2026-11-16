// Shared projection for discovery and matching queries.
export const listingPublicLocationSql = (alias: 'p' | 'r', label: 'geo_zone' | 'geo_area', projection = 'public_point') => `
    CROSS JOIN LATERAL (SELECT
        CASE WHEN ${alias}.public_settlement_code IS NOT NULL THEN ST_Y(${alias}.public_location::geometry) END AS latitude,
        CASE WHEN ${alias}.public_settlement_code IS NOT NULL THEN ST_X(${alias}.public_location::geometry) END AS longitude,
        ${alias}.public_settlement_code AS settlement_code, ${alias}.show_exact_location AS exact,
        ${alias}.public_settlement_name AS ${label}
    ) ${projection}`

export const requestPublicLocationSql = listingPublicLocationSql('r', 'geo_area')
